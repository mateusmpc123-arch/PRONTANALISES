# Guia Completo de Implantação na Hostinger – Prontanálises Medicina Diagnóstica

Este guia orienta a implantação definitiva e independente do sistema da **Prontanálises Medicina Diagnóstica** na **Hostinger** (**Aplicação Web Node.js 22 LTS / 24 LTS + Banco de Dados MySQL/MariaDB**), seja via **GitHub integrado ao hPanel** (recomendado) ou via **pacote ZIP**.

---

## 1. Visão Geral da Arquitetura em Produção

A aplicação opera de forma unificada (**Frontend + Backend no mesmo domínio**):

- **Backend (`dist-server/server.mjs`):** Servidor Express compilado que escuta automaticamente `process.env.PORT`, responde às rotas `/api/*`, entrega os arquivos estáticos compilados do React (`dist/`) e trata o roteamento SPA sem erro 404.
- **Frontend (`dist/`):** Aplicação React + TypeScript + Tailwind CSS compilada pelo Vite, consumindo APIs relativas (`/api/...`).
- **Banco de Dados Persistente:** Em `NODE_ENV=production`, a aplicação exige **MySQL 8 / MariaDB 10.6+**. Por segurança, não há fallback silencioso para SQLite em produção.
- **Assistente Guiado de Instalação (`/install`):** Instalador visual protegido em 8 etapas semelhante ao do WordPress, com bloqueio permanente (`HTTP 410`) após a conclusão.

---

## 2. Pré-requisitos na Hostinger

1. Plano na Hostinger compatível com **Aplicações Web Node.js** com **Node.js 22 LTS ou 24 LTS (`>= 22.12.0`)** ou VPS Linux.
2. Acesso ao **hPanel** da Hostinger.
3. Um banco de dados **MySQL** criado no hPanel (charset `utf8mb4_unicode_ci`).
4. Domínio definitivo apontado com certificado **SSL (HTTPS)** ativo.

> **Importante:** Planos de hospedagem exclusivamente PHP/estática não executam aplicações Node.js contínuas. Utilize o recurso **Node.js Web App** no hPanel ou VPS.

---

## 3. Fluxo Recomendado via GitHub (ou Exportação ZIP)

### Opção A — GitHub conectado à Hostinger (Recomendado)
1. Envie o código do Google AI Studio para o seu repositório privado no GitHub.
2. Os workflows `.github/workflows/ci.yml` e `.github/workflows/deploy.yml` validam tipagem, auditoria de dependências, compilação e suíte E2E automaticamente.
3. No hPanel da Hostinger, conecte o repositório GitHub apontando para a branch `main` (detalhes completos em **[AUTOMACAO-GITHUB.md](./AUTOMACAO-GITHUB.md)**).

### Opção B — Envio por Arquivo ZIP
Se optar por enviar via ZIP, exclua sempre `node_modules/`, `.env`, `.git/`, `data/`, `storage/`, `dist/`, `dist-server/`, `*.db*`, `*.sqlite*`, `*.enc` e `*.log`:

```bash
zip -r prontanalises-hostinger-final.zip . \
  -x "node_modules/*" ".git/*" ".aistudio/*" "data/*" "storage/*" "dist/*" "dist-server/*" "*.db*" "*.sqlite*" "*.log" "*.enc" "*.zip" ".env"
```

---

## 4. Criar o Banco de Dados MySQL no hPanel

1. Acesse o **hPanel → Bancos de dados → Gerenciamento**.
2. Crie um banco MySQL e um usuário dedicado com senha forte e anote:
   - `DB_HOST` (normalmente `localhost` ou `127.0.0.1`)
   - `DB_PORT` (`3306`)
   - `DB_NAME`, `DB_USER` e `DB_PASSWORD`
3. A estrutura (`migrations/001_initial_schema.sql`) e os dados institucionais oficiais (`migrations/002_seed_institutional_data.sql`) serão aplicados automaticamente pelo assistente `/install` (Etapa 3) ou via `npm run db:migrate` / importação manual de `database/database.sql` no phpMyAdmin.

> **Nenhum usuário administrador padrão ou dado fictício de paciente é criado automaticamente.**

---

## 5. Configurar a Aplicação Node.js e Variáveis no hPanel

No hPanel → **Sites → Aplicações Web Node.js**:
- **Versão do Node.js:** `22.x LTS` (ou `24.x LTS`)
- **Entry point:** `dist-server/server.mjs`
- **Install:** `npm ci`
- **Build:** `npm run build`
- **Start:** `npm start` *(usa automaticamente `process.env.PORT`)*

### Variáveis de Ambiente Recomendadas

#### 1. Modo com Assistente Visual `/install` (Primeiro Setup Guiado)
Defina no hPanel antes da primeira inicialização:
- `NODE_ENV=production`
- `APP_URL=https://seudominio.com.br`
- `ADMIN_BOOTSTRAP_PASSCODE` *(mín. 16 caracteres exclusivos para liberar `/install`)*
- `STORAGE_DIR=/home/SEU_USUARIO/prontanalises_storage` *(diretório fora da pasta de deploy)*
- `CLINICAL_MODULE_ENABLED=false`
- **Modo assistido de primeiro setup (opcional):**
  - Se `DB_HOST`, `SESSION_SECRET` e `CLINICAL_ENCRYPTION_KEY` já forem definidos no hPanel, `/install` inicia diretamente validando tudo e concluindo migrações + criação do administrador.
  - Caso deseje informar as credenciais do MySQL e gerar `SESSION_SECRET` / `CLINICAL_ENCRYPTION_KEY` diretamente pela tela do `/install`, defina temporariamente `PRONTANALISES_INSTALL_MODE=1` na primeira subida, conclua as 8 etapas em `/install` e remova `PRONTANALISES_INSTALL_MODE` após concluir.

#### 2. Lista Completa de Variáveis Obrigatórias em Produção Contínua
| Variável | Regra / Formato | Observação |
| --- | --- | --- |
| `NODE_ENV` | `production` | Exige MySQL/MariaDB, chaves fortes, cookies seguros e CSP estrita |
| `APP_URL` | `https://...` | Domínio oficial com HTTPS (usado em CORS, cookies e SEO) |
| `DB_HOST` / `DB_PORT` | `localhost` / `3306` | Host e porta do MySQL da Hostinger |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | Credenciais do hPanel | Banco criado para a Prontanálises |
| `SESSION_SECRET` | >= 32 chars aleatórios | Gerado pelo `/install` ou por `npm run secrets:generate` |
| `CLINICAL_ENCRYPTION_KEY` | 64 chars hex (32 bytes) | Chave AES-256-GCM para backups e laudos internos |
| `ADMIN_BOOTSTRAP_PASSCODE` | >= 16 chars | Exigido apenas para destravar `/install` ou `/admin` no primeiro acesso |
| `CLINICAL_MODULE_ENABLED` | `false` (padrão) | Mantém apenas Modalidade 1 (portal oficial externo) ativa |
| `STORAGE_DIR` | Caminho absoluto fora de `public/` | Persiste `public_uploads/`, `backups/`, `config/`, `logs/` |

> **Não defina `PORT` manualmente na Hostinger:** o servidor respeita `process.env.PORT`.

---

## 6. Usando o Assistente de Instalação (`/install`) em 8 Etapas

1. Acesse **`https://seudominio.com.br/install`**.
2. **Etapa 1 (Bem-vindo):** Insira o código exclusivo configurado em `ADMIN_BOOTSTRAP_PASSCODE`.
3. **Etapa 2 (Verificação do Ambiente):** Valida Node.js >= 22, build compilado, migrações, permissões de armazenamento, HTTPS e variáveis detectadas.
4. **Etapa 3 (Banco de Dados e Migrações):** Testa a conexão MySQL e executa `001_initial_schema.sql` e `002_seed_institutional_data.sql` de forma idempotente (preservando dados já existentes).
5. **Etapa 4 (Segurança):** Verifica ou gera automaticamente `SESSION_SECRET` e `CLINICAL_ENCRYPTION_KEY` no servidor (`chmod 0600` em `STORAGE_DIR/config/`, sem expor chaves no navegador).
6. **Etapa 5 (Superadministrador e MFA):** Cria o primeiro Superadministrador com senha forte e valida imediatamente o aplicativo autenticador **TOTP (MFA)**.
7. **Etapa 6 (Dados Institucionais):** Confirma nome comercial, endereço, horários, telefones e dados preservados da clínica.
8. **Etapa 7 (Integrações Opcionais):** Permite informar o código Google Search Console ou clicar em **Configurar posteriormente** (SMTP, WhatsApp e API Laboratorial são configurados via variáveis de ambiente no hPanel).
9. **Etapa 8 (Conclusão):** Valida tudo, grava `install_completed = '1'` no banco e **desativa `/install` e `/api/install/*` permanentemente (`HTTP 410`)**.

---

## 7. Painel Administrativo e Configurações do Sistema (`/admin`)

Após concluir a instalação, acesse **`https://seudominio.com.br/admin`**:

- Abra **Configurações do sistema** no menu lateral para visualizar os **10 indicadores em tempo real** (*Banco de dados, Servidor, HTTPS, Armazenamento, E-mail, WhatsApp, API laboratorial, Último backup, Versão e Última atualização*), todas as **14 áreas operacionais** e executar o botão **Executar diagnóstico do sistema**.
- Em **Backups Criptografados**, configure a retenção máxima (padrão: 14 cópias) e gere pacotes completos em AES-256-GCM (banco de dados + mídias). Veja detalhes em **[BACKUP-E-RESTAURACAO.md](./BACKUP-E-RESTAURACAO.md)**.

---

## 8. Verificação Pós-Implantação

```bash
curl -s https://seudominio.com.br/api/health
```

Saída esperada (sem expor segredos):
```json
{"status":"ok","database":"connected","driver":"mysql","timezone":"America/Porto_Velho"}
```

Confirme também no navegador:
- Acesso direto e F5 em `/`, `/sobre-nos`, `/exames-laboratoriais`, `/blog`, `/agendar`, `/portal-do-paciente` e `/admin`.
- Confirme que `/install` exibe estado bloqueado após a conclusão.
- Confira `/robots.txt` e `/sitemap.xml`.
