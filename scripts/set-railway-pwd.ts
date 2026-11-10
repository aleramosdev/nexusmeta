import { execSync } from 'node:child_process';

const password = 'Ale&Lili1001';
console.log('Enviando ADMIN_INITIAL_PASSWORD para Railway...');
execSync(`npx -y @railway/cli variable set "ADMIN_INITIAL_PASSWORD=${password.replace(/&/g, '^&')}" --skip-deploys`, {
  shell: 'cmd.exe',
  stdio: 'inherit',
});
console.log('Concluído!');
