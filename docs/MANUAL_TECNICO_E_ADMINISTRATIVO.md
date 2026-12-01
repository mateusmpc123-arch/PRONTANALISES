# Manual Técnico e Administrativo — Prontanálises Medicina Diagnóstica

## 1. Arquitetura Geral
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + React Router + Recharts.
- **Backend**: Node.js + Express (`server.ts`) servindo APIs RESTful (`/api/auth`, `/api/public`, `/api/patient`, `/api/admin`), redirecionamentos 301 legados, `/robots.txt` e `/sitemap.xml` dinâmicos.
- **Banco de Dados**: SQLite relacional nativo (`node:sqlite` / `DatabaseSync`) em `data/prontanalises.db` com `WAL` e `PRAGMA foreign_keys = ON` (36+ tabelas com RBAC, versionamento de páginas/blog/laudos, sessões, auditoria imutável e consentimentos LGPD).
- **Armazenamento Protegido**: Laudos clínicos em PDF (`storage/clinical/`) e backups (`storage/backups/`) são criptografados em repouso com **AES-256-GCM** e acompanhados de checksum **SHA-256**.

## 2. Variáveis de Ambiente (`.env`)
- `APP_URL`: URL pública oficial do sistema.
- `DATA_ENCRYPTION_KEY`: Chave secreta de 32+ bytes em hex ou texto forte para criptografia AES-256-GCM de laudos e backups.
- `ADMIN_BOOTSTRAP_PASSCODE` *(opcional recomendado em produção)*: Código exigido na criação do primeiro Superadministrador.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`: Credenciais SMTP reais para envio de recuperação de senha e avisos transacionais.

## 3. Primeiro Acesso e Criação do Superadministrador
1. Não existem usuários administrativos nem senhas padrão pré-gravadas no banco.
2. Acesse `/admin`. Se ainda não existir usuário com perfil `superadmin`, o sistema exibirá a tela segura **Configurar Superadministrador**.
3. Preencha nome, e-mail corporativo e senha forte (mínimo 10 caracteres com maiúscula, minúscula, número e símbolo).
4. Em seguida, vincule o **autenticador TOTP** (Google Authenticator ou Authy) utilizando a chave exibida e confirme o código de 6 dígitos. Todo membro da equipe interna tem MFA obrigatório.

## 4. Perfis RBAC Disponíveis
- `superadmin`: Gestão técnica, CMS, usuários, segurança, auditoria e backups (sem permissão clínica de liberação de laudo por separação de funções).
- `admin_institucional`: Gestão de conteúdo do site, exames, corpo clínico e mensagens.
- `recepcionista`: Agenda, agendamentos, mensagens de contato e validação cadastral básica de pacientes.
- `operador_laboratorial`: Lançamento de pedidos e upload de PDFs criptografados (sem permissão de liberação final).
- `responsavel_tecnico`: Conferência, validação, liberação e retificação técnica de laudos.
- `editor_blog`: Gestão exclusiva do Blog e biblioteca de mídia.
- `responsavel_privacidade`: Solicitações de titulares, consentimentos e consulta à auditoria.
- `paciente`: Acesso restrito aos próprios agendamentos, notificações, dados e laudos liberados.

## 5. Backups Criptografados e Restauração
1. No painel `/admin` > **Backups Criptografados**, clique em **Gerar backup agora** para criar um snapshot consistente via `VACUUM INTO`, compactado e criptografado com AES-256-GCM.
2. Clique em **Verificar integridade** para validar a descriptografia e o hash SHA-256 + cabeçalho SQLite.
3. Para restaurar em ambiente de servidor: descriptografe o arquivo `.db.enc` com a mesma `DATA_ENCRYPTION_KEY`, substitua `data/prontanalises.db` com o servidor parado e reinicie a aplicação.

## 6. Integrações Externas Pendentes de Credenciais Reais
- **Portal Oficial de Resultados (Modalidade 1)**: Ativo por padrão apontando para `https://www.laboratorioprontanalises.com.br/`.
- **Módulo Próprio de Laudos (Modalidade 2)**: Desativado por padrão (`results_mode = 'external'`). Só altere para `internal` em **Integrações e SEO** após validação formal clínica, jurídica e técnica da direção do laboratório (assinatura digital ICP-Brasil se exigida, conferência de fluxo com Responsável Técnico CRM/CRF/CRBM e política de retenção).
- **SMTP / E-mail Transacional**: Configurar `SMTP_*` para disparo automático de links de recuperação de senha.
- **WhatsApp Business API / LIS Laboratorial / Google Maps Platform / Google Search Console**: Disponíveis para ativação futura no menu **Integrações e SEO** do painel administrativo.
