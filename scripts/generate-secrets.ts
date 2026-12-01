import crypto from 'node:crypto';

const sessionSecret = crypto.randomBytes(48).toString('hex');
const clinicalEncryptionKey = crypto.randomBytes(32).toString('hex');
const bootstrapPasscode = crypto.randomBytes(16).toString('hex');

console.log('# ============================================================================');
console.log('# Prontanálises – Chaves Seguras Geradas para Produção (Hostinger)');
console.log('# Copie estes valores apenas para o painel de Variáveis de Ambiente (.env).');
console.log('# Nunca armazene este resultado em repositório público.');
console.log('# Mantenha CLINICAL_MODULE_ENABLED=false até homologação clínica e jurídica.');
console.log('# ============================================================================\n');
console.log(`SESSION_SECRET=${sessionSecret}`);
console.log(`CLINICAL_ENCRYPTION_KEY=${clinicalEncryptionKey}`);
console.log(`ADMIN_BOOTSTRAP_PASSCODE=${bootstrapPasscode}`);
console.log('CLINICAL_MODULE_ENABLED=false');
