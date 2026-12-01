# Automação GitHub → CI/CD → Hostinger – Prontanálises

Este guia descreve a esteira completa de integração e implantação contínua:

```text
Google AI Studio → Repositório GitHub → GitHub Actions (CI + Segurança + E2E) → Hostinger (Node.js + MySQL)
```

---

## 1. Workflows Configurados no Repositório

### A. Integração Contínua (`.github/workflows/ci.yml`)
Executado automaticamente em todo `push` nas branches `main` e `develop`, e em todos os `pull_request` para `main`:

1. **Verificação de higiene de segredos:** Recusa o build caso algum arquivo `.env`, `*.enc`, `*.pem`, `*.key` ou `prontanalises.secrets.json` tenha sido enviado por engano ao repositório.
2. **Instalação determinística:** `npm ci` usando Node.js 22 LTS.
3. **Verificação estática:** `npm run lint` (`tsc --noEmit`).
4. **Auditoria de dependências de produção:** `npm audit --omit=dev --audit-level=high`.
5. **Compilação completa:** `npm run build` (gera `dist/` + `dist-server/server.mjs`) e conferência dos artefatos.
6. **Suíte E2E completa (`npm test`):** Valida inicialização estrita em produção, assistente `/install` em 8 etapas + trava permanente `HTTP 410`, painel **Configurações do sistema**, diagnóstico ao vivo, backup completo AES-256-GCM com retenção, RBAC, CSRF, anti-SSRF, sanitização XSS e persistência após reinicialização.

### B. Implantação (`.github/workflows/deploy.yml`)
Executado em `push` na branch `main` ou manualmente (`workflow_dispatch`):

1. Executa primeiro o job `quality-gate` (todos os passos do CI). O deploy **só é liberado** se 100% dos testes e verificações passarem.
2. **Duas formas compatíveis com a Hostinger:**
   - **Modo 1 — Git Integrado no hPanel da Hostinger (Padrão):** Se você conectou o repositório GitHub diretamente pelo painel da Hostinger (branch `main`), o hPanel detecta a atualização em `main` e executa `npm ci && npm run build && npm start`. O job `deploy-ssh` permanece inativo sem exigir configuração extra.
   - **Modo 2 — Deploy Automático via SSH (Planos Hostinger com SSH/VPS):** Para ativar, defina no GitHub (**Settings → Secrets and variables → Actions**):
     - Variable: `HOSTINGER_DEPLOY_METHOD` = `ssh`
     - Variable opcional: `HOSTINGER_SSH_PORT` = porta SSH (ex.: `65002` na Hostinger compartilhada ou `22` em VPS)
     - Variable opcional: `APP_HEALTHCHECK_URL` = `https://seudominio.com.br/api/health`
     - Secret `HOSTINGER_SSH_HOST`: IP ou hostname do servidor
     - Secret `HOSTINGER_SSH_USER`: usuário SSH da hospedagem
     - Secret `HOSTINGER_SSH_KEY`: chave privada SSH dedicada ao deploy
     - Secret `HOSTINGER_APP_PATH`: caminho absoluto da aplicação no servidor

> **Preservação em atualizações:** Tanto o `.gitignore` quanto o script de deploy garantem que `.env`, `storage/`, `data/`, mídias enviadas (`/uploads/...`), backups e o banco MySQL **nunca sejam sobrescritos** em novos deploys.

---

## 2. Proteção Recomendada na Branch `main` (GitHub)

No repositório do GitHub (**Settings → Branches → Branch protection rules** para `main`), habilite:
- **Require a pull request before merging**
- **Require status checks to pass before merging** → selecione `Build, Lint, Auditoria de Segurança e Testes E2E`
- **Do not allow bypassing the above settings** (opcional para equipe)

---

## 3. Como Atualizar o Sistema com Segurança no Dia a Dia

1. Envie suas alterações para uma branch ou Pull Request e aguarde a aprovação verde do workflow `CI`.
2. Faça o merge na branch `main`.
3. Se usar **Modo 1 (Git do hPanel)**, confira no painel da Hostinger a conclusão do rebuild/restart; se usar **Modo 2 (SSH)**, o `deploy.yml` executará `npm ci`, `npm run db:migrate`, `npm run build` e reiniciará o serviço automaticamente.
4. Após a atualização, acesse `/admin → Configurações do sistema` e clique em **Executar diagnóstico do sistema** para confirmar banco, armazenamento e versão atualizada.

---

## 4. Procedimento de Rollback (Reversão Segura)

Caso uma atualização apresente problema após publicação:

1. **Não apague o banco MySQL nem a pasta `STORAGE_DIR`!**
2. **Antes de reverter código**, se houve alteração de dados críticos, gere ou verifique o último backup em `STORAGE_DIR/backups/`.
3. **Pelo GitHub:**
   - Abra o Pull Request ou commit em `main` que causou regressão e clique em **Revert**, ou localmente:
   ```bash
   git revert <HASH_DO_COMMIT>
   git push origin main
   ```
   - O workflow de CI validará a versão revertida e o deploy publicará o build anterior com segurança.
4. **Se precisar reverter também uma migração ou estado do banco:** Siga o guia **[BACKUP-E-RESTAURACAO.md](./BACKUP-E-RESTAURACAO.md)** antes de recolocar o servidor no ar.
