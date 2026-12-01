# Segurança e Proteção de Dados – Prontanálises Medicina Diagnóstica

Este documento descreve as medidas técnicas e operacionais aplicadas à plataforma da Prontanálises para proteção de dados pessoais, operacionais e de saúde.

## 1. Inicialização Segura, Segredos e Assistente `/install`

- **Inicialização estrita em produção (`NODE_ENV=production`):** Sem `PRONTANALISES_INSTALL_MODE=1`, a aplicação recusa iniciar caso `SESSION_SECRET` (< 32 caracteres ou valor placeholder), `CLINICAL_ENCRYPTION_KEY` (diferente de 64 caracteres hex) ou credenciais MySQL/MariaDB (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) estejam ausentes ou inválidas.
- **Armazenamento protegido de chaves geradas:** Chaves criadas pelo instalador `/install` são gravadas com `chmod 0600` em `STORAGE_DIR/config/prontanalises.secrets.json` (fora de `public/` e `dist/`), nunca são enviadas ao navegador em respostas HTTP e nunca são gravadas no código-fonte ou no Git.
- **Desbloqueio exclusivo do instalador:** O acesso ao assistente `/install` (`/api/install/*`) e ao bootstrap inicial (`/api/auth/bootstrap-admin`) exige `ADMIN_BOOTSTRAP_PASSCODE` (>= 16 caracteres) comparado com `crypto.timingSafeEqual`, sob limitador dedicado (5 tentativas / 15 min) e verificação de origem CSRF.
- **Bloqueio permanente após uso (`HTTP 410`):** Assim que o instalador finaliza (`install_completed = '1'`) ou o Superadministrador é criado, todas as rotas de bootstrap e instalação passam a responder `HTTP 410 Gone`, as sessões temporárias do instalador são revogadas e nenhum novo administrador inicial pode ser criado pela web.
- **Painel sem exposição de segredos:** O painel **Configurações do sistema** (`/api/admin/system-settings`) exibe apenas status operacionais (`Funcionando`, `Não configurado`, `Desativado`, `Erro de configuração`), nunca retornando senhas, tokens ou chaves criptográficas.

## 2. Controle de Acesso, Sessões e CSRF

- **Senhas com `scrypt`:** Hashes derivados com salt aleatório de 16 bytes (`N=16384, r=8, p=1`), exigindo senha forte (mínimo 10 caracteres com maiúscula, minúscula, número e símbolo).
- **MFA (TOTP RFC 6238):** Obrigatório para todos os perfis internos da clínica antes de acessar qualquer rota `/api/admin/*`.
- **Bloqueio contra força bruta:** Bloqueio temporário após 5 falhas consecutivas e limitadores por IP por categoria de rota.
- **Cookies e CSRF endurecidos:** `HttpOnly`, `SameSite` ajustado ao contexto (`Lax` no mesmo domínio; `None; Secure; Partitioned` apenas quando embutido HTTPS cross-site), expiração por inatividade (45 min), revogação ao trocar senha/desativar conta e validação exata de `Origin`/`Host` para requisições autenticadas por cookie.

## 3. Separação de Perfis (RBAC) e Anti-Escalonamento

- `superadmin`: configurações técnicas, sistema, usuários, integrações e backups (único perfil autorizado a criar, editar ou emitir tokens de recuperação de outros `superadmin`).
- `admin_institucional`: páginas, banners, menus, serviços, exames, corpo clínico e convênios.
- `editor_blog`: criação e edição de artigos (bloqueado de pacientes, agendamentos e laudos).
- `recepcionista`: agendamentos e dados cadastrais básicos para atendimento.
- `operador_laboratorial`: pedidos e envio de PDFs criptografados (quando habilitado).
- `responsavel_tecnico`: conferência, validação e liberação/retificação de laudos.
- `responsavel_privacidade`: solicitações de titulares LGPD e auditoria.
- `paciente`: acesso estrito aos próprios registros (proteção anti-IDOR).
- Nenhuma conta interna pode desativar a si mesma nem escalar privilégios para `superadmin`.

## 4. Kill-Switch Clínico, Criptografia e Armazenamento Protegido

- **`CLINICAL_MODULE_ENABLED=false` (padrão):** Mantém ativa apenas a **Modalidade 1** (redirecionamento para o portal oficial externo `https://www.laboratorioprontanalises.com.br/`). Enquanto desativado, o backend bloqueia com `HTTP 403` qualquer troca para modo interno, criação de pedidos, upload de PDFs e geração de links de download.
- **AES-256-GCM:** Pacotes completos de backup (`storage/backups`, formato `PRONTANALISES_BUNDLE_V2` com banco + mídias) e laudos internos (`storage/clinical_pdfs`) são criptografados com a chave de 32 bytes definida em `CLINICAL_ENCRYPTION_KEY`.
- **Downloads assinados de uso único:** Tokens temporários (120 segundos) vinculados ao titular autenticado e invalidados após o primeiro download.
- **Validação binária e de erros de upload:** Imagens (PNG/JPEG/WebP) e PDFs validam magic bytes reais, usam `resolveSafePath` contra path traversal e retornam respostas JSON explícitas para arquivos acima do limite (`HTTP 413`).

## 5. Proteção XSS, Anti-SSRF, Esteira GitHub e LGPD

- **Sanitização estrita por allowlist:** Conteúdos do blog passam por `sanitize-html` no backend (na gravação e na leitura pública) e por allowlist DOM no frontend, bloqueando `<script>`, `<iframe>`, `<svg>`, eventos `on*` e URIs `javascript:`.
- **Anti-SSRF em integrações:** Endpoints configurados em integrações externas são validados contra protocolos não-HTTP(S), `localhost`, ranges IPv4 privados (`10/8`, `172.16/12`, `192.168/16`, `169.254/16`, loopback) e IPv6 locais/ULA.
- **Higiene no GitHub Actions:** O workflow de CI bloqueia arquivos `.env`, `*.enc`, `*.pem`, `*.key` e `prontanalises.secrets.json`, executa `npm audit --omit=dev --audit-level=high` e exige aprovação completa da suíte E2E antes de liberar atualizações.
- **Cabeçalhos de segurança:** `Content-Security-Policy` estrita em produção (sem `'unsafe-eval'`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Cache-Control: no-store` em rotas privadas.
- **Auditoria e Canal LGPD:** Registro contínuo em `audit_logs` e `security_events`, além de portal dedicado de privacidade e preferências de cookies.

> Nota de conformidade: Estes controles oferecem base técnica robusta de segurança da informação e apoio à adequação à LGPD; aspectos administrativos, contratos com operadores e políticas internas da clínica devem ser formalmente revisados pela governança e assessoria jurídica antes de habilitar `CLINICAL_MODULE_ENABLED=true`.
