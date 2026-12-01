# Guia de Backup e Restauração – Prontanálises Medicina Diagnóstica

Este guia explica como funcionam os backups criptografados da aplicação e o passo a passo oficial para restauração completa em caso de incidente ou migração de servidor.

---

## 1. O que é incluído no Backup Automático/Manual

Ao clicar em **Gerar backup agora** (ou via rotina automática quando habilitada), o servidor cria um pacote unificado no formato **`PRONTANALISES_BUNDLE_V2`** contendo:

1. **Snapshot completo do banco de dados:**
   - Em produção (`mysql`): exportação SQL consistente das tabelas, registros institucionais, agendamentos, artigos do blog, menus, configurações, auditoria e metadados.
   - Em desenvolvimento local (`sqlite`): cópia íntegra dos dados locais.
2. **Mídias enviadas pelo painel (`/uploads/...`):** Todas as imagens enviadas em `STORAGE_DIR/public_uploads` (dentro do limite seguro de 25 MB agregados por pacote para proteger a memória da hospedagem).
3. **Criptografia e Integridade:**
   - O pacote inteiro é criptografado com **AES-256-GCM** usando a chave definida em `CLINICAL_ENCRYPTION_KEY`.
   - É calculado um hash **SHA-256** armazenado na tabela `backups` para verificação instantânea pelo botão **Verificar integridade** no painel `/admin`.
   - Os arquivos são gravados fora da pasta pública (`STORAGE_DIR/backups/*.bundle.enc`), bloqueados contra commit pelo `.gitignore`.

> **Importante:** Salve uma cópia offline segura (em cofre de senhas corporativo) da variável `CLINICAL_ENCRYPTION_KEY`. Sem essa chave de 64 caracteres hexadecimais, nenhum arquivo `.bundle.enc` pode ser descriptografado.

---

## 2. Política de Retenção e Rotina Automática

Em **`/admin → Backups Criptografados`**:

- **Retenção máxima de cópias (`3` a `100`, padrão `14`):** Sempre que um novo backup é criado (ou quando a política é salva), o servidor remove automaticamente os arquivos e registros excedentes mais antigos, mantendo apenas a quantidade configurada.
- **Rotina diária automática (24h):** Quando ativada no painel, o servidor Node.js agenda automaticamente a geração de um backup completo a cada 24 horas enquanto o processo permanecer em execução.
- **Limitação da hospedagem compartilhada:** Em planos em que a Hostinger hiberna ou recicla processos ociosos, o temporizador interno pode ser reiniciado junto com o container. Por isso, mantenha também ativados os **Backups Automáticos de MySQL no hPanel da Hostinger**.

---

## 3. Como Baixar e Verificar Backups Regularmente

1. Acesse `/admin → Backups Criptografados`.
2. Clique em **Verificar integridade** para validar descriptografia AES-256-GCM + SHA-256 + assinatura estrutural do pacote.
3. Clique em **Baixar** e armazene o arquivo `.bundle.enc` em repositório externo seguro da clínica (ex.: disco corporativo ou nuvem privada com MFA).

---

## 4. Como Restaurar em Caso de Desastre ou Migração

### Etapa 1 — Preparar o Novo Ambiente
1. Configure a aplicação Node.js 22/24 LTS e um banco MySQL vazio na Hostinger.
2. Defina no hPanel exatamente a **mesma `CLINICAL_ENCRYPTION_KEY`** utilizada quando o backup foi gerado.
3. Execute `npm ci && npm run build`.

### Etapa 2 — Descriptografar o Pacote `.bundle.enc` (via Node.js no SSH ou máquina segura)
Utilize o próprio módulo `decryptBuffer` do projeto com a mesma `CLINICAL_ENCRYPTION_KEY` no ambiente para extrair `dbSnapshot.sql` e os arquivos de `mediaFiles` para `STORAGE_DIR/public_uploads/`:

```bash
NODE_ENV=production CLINICAL_ENCRYPTION_KEY="SUA_CHAVE_DE_64_HEX" node --input-type=module -e "
import fs from 'node:fs';
import crypto from 'node:crypto';

const key = Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY, 'hex');
const buf = fs.readFileSync(process.argv[1]);
const iv = buf.subarray(0, 12);
const tag = buf.subarray(12, 28);
const enc = buf.subarray(28);
const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
decipher.setAuthTag(tag);
const plain = Buffer.concat([decipher.update(enc), decipher.final()]);
const bundle = JSON.parse(plain.toString('utf8'));

if (bundle.format !== 'PRONTANALISES_BUNDLE_V2') throw new Error('Formato inesperado');
fs.writeFileSync('restore_db.sql', Buffer.from(bundle.dbBase64, 'base64'));
fs.mkdirSync('restore_uploads', { recursive: true });
for (const m of bundle.mediaFiles || []) {
  fs.writeFileSync('restore_uploads/' + m.filename, Buffer.from(m.base64, 'base64'));
}
console.log('Extraído:', bundle.createdAt, 'Driver:', bundle.driver, 'Mídias:', (bundle.mediaFiles || []).length);
" /caminho/do/prontanalises_backup_mysql_XXXX.bundle.enc
```

### Etapa 3 — Restaurar Banco de Dados e Mídias
1. Importe `restore_db.sql` no banco MySQL pelo **phpMyAdmin** ou `mysql -u USUARIO -p NOME_DO_BANCO < restore_db.sql`.
2. Copie os arquivos de `restore_uploads/*` para `STORAGE_DIR/public_uploads/`.
3. Apague os arquivos temporários descriptografados (`rm -f restore_db.sql && rm -rf restore_uploads`).
4. Inicie a aplicação (`npm start`) e confira `/api/health` e `/admin → Configurações do sistema`.
