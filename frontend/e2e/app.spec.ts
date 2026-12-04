import { randomUUID } from 'node:crypto';
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { createPool } from '../../backend/src/db/pool';
import { loadConfig } from '../../backend/src/config';
import { deriveKeys } from '../src/crypto/kdf';
import { createVaultKey } from '../src/crypto/vault';
import { encryptItem } from '../src/crypto/items';
import { randomBytes, toBase64Url } from '../src/crypto/encoding';

// Conexão fixa ao banco descartável do compose.test.yml. Nunca lê .env da aplicação.
const db = createPool(
  loadConfig({
    DATABASE_URL:
      'postgres://acceptance:acceptance-only-password@127.0.0.1:55441/vaultzero_acceptance',
    PRELOGIN_SECRET: 'acceptance-only-secret-at-least-32-characters',
    ALLOWED_ORIGIN: 'https://localhost:9443',
    NODE_ENV: 'test',
  }),
);
const password = 'Cobalto!Vento-Lago_47#Neblina';
const newPassword = 'Luar!Montanha-Rio_86#Horizonte';
const header = { 'X-Requested-With': 'vaultzero' };
const users = new Set<string>();
test.afterEach(async () => {
  for (const id of users) await db.query('DELETE FROM users WHERE id = $1', [id]);
  users.clear();
});
test.afterAll(async () => {
  await db.end();
});

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
}
async function navigate(page: Page, name: RegExp) {
  await page
    .locator('.side-nav a:visible, .bottom-nav a:visible')
    .filter({ hasText: name })
    .first()
    .click();
}
async function openVault(page: Page) {
  await navigate(page, /Gerador/);
  await navigate(page, /Cofre|cofre/);
}
async function login(page: Page, email: string, secret = password) {
  await page.goto('/login');
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Sua senha mestra').fill(secret);
  await page.getByRole('button', { name: 'Entrar no cofre' }).click();
  await expect(page.getByRole('heading', { name: /Meu cofre/ })).toBeVisible();
}
async function seed(request: APIRequestContext, count = 2) {
  const id = randomUUID();
  users.add(id);
  const email = `${id}@example.test`;
  const salt = randomBytes(16);
  const keys = await deriveKeys(password, salt);
  const vault = await createVaultKey(keys.kek, id);
  expect(
    (
      await request.post('/api/auth/register', {
        headers: header,
        data: {
          id,
          email,
          authKey: toBase64Url(keys.authKey),
          kdfSalt: toBase64Url(salt),
          kdfIterations: 600000,
          wrappedVaultKey: toBase64Url(vault.wrapped),
          wrappedVaultIv: toBase64Url(vault.iv),
        },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await request.post('/api/auth/login', {
        headers: header,
        data: { email, authKey: toBase64Url(keys.authKey) },
      })
    ).status(),
  ).toBe(200);
  for (let i = 0; i < count; i++) {
    const itemId = randomUUID();
    const blob = await encryptItem(
      {
        title: `Credencial ${String(i).padStart(3, '0')}`,
        url: 'https://example.test',
        username: 'usuario-canario',
        password: 'SEGREDO-DO-ITEM-CANARIO',
        notes: '',
      },
      vault.vaultKey,
      id,
      itemId,
    );
    expect(
      (
        await request.post('/api/vault/items', {
          headers: header,
          data: {
            id: itemId,
            version: 1,
            iv: toBase64Url(blob.iv),
            ciphertext: toBase64Url(blob.ciphertext),
          },
        })
      ).status(),
    ).toBe(201);
  }
  keys.authKey.fill(0);
  await request.post('/api/auth/logout', { headers: header });
  return { id, email };
}

test('cadastro, CRUD, gerador, troca da senha, bloqueio e logout', async ({ page }, info) => {
  const email = `${randomUUID()}@example.test`;
  const bodies: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/')) bodies.push(request.postData() ?? '');
  });
  await page.goto('/register');
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Crie uma senha mestra forte').fill(password);
  await page.getByPlaceholder('Repita sua senha mestra').fill(password);
  await page.getByRole('checkbox').check();
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('cadastro.png') });
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  await expect(page.getByText('Seu cofre está pronto')).toBeVisible();
  const id = (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
  users.add(id);
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('cofre-vazio.png') });
  await page.getByRole('button', { name: 'Nova credencial' }).click();
  await page.getByPlaceholder('Ex.: Meu e-mail').fill('TITULO-CANARIO-PRIVADO');
  await page.getByPlaceholder('seu usuário').fill('USUARIO-CANARIO-PRIVADO');
  await page.getByRole('button', { name: 'Gerar senha forte' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await noOverflow(page);
  const slider = dialog.getByRole('slider');
  await slider.focus();
  for (let i = 0; i < 4; i++) await slider.press('ArrowRight');
  const generated = await dialog.getByLabel('Senha gerada', { exact: true }).innerText();
  expect(generated).toHaveLength(24);
  await page.screenshot({ path: info.outputPath('gerador.png') });
  await dialog.getByRole('button', { name: 'Usar esta senha' }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'Salvar credencial' }).click();
  await expect(page.getByText('Credencial salva com segurança.')).toBeVisible();
  const records = (await db.query('SELECT * FROM vault_items WHERE user_id = $1', [id])).rows;
  const serialized = JSON.stringify(records);
  const wire = bodies.join('\n');
  for (const secret of [password, generated, 'TITULO-CANARIO-PRIVADO', 'USUARIO-CANARIO-PRIVADO']) {
    expect(wire).not.toContain(secret);
    expect(serialized).not.toContain(secret);
    expect(records[0].ciphertext.toString('utf8')).not.toContain(secret);
  }
  const accounts = (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows;
  expect(JSON.stringify(accounts)).not.toContain(password);
  expect(accounts[0].auth_hash).toMatch(/^\$argon2id\$/);
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByPlaceholder('Detalhes opcionais').fill('Notas atualizadas');
  await page.getByRole('button', { name: 'Salvar credencial' }).click();
  await expect(page.getByText('Notas atualizadas')).toBeVisible();
  const beforeChange = (
    await db.query('SELECT ciphertext FROM vault_items WHERE user_id = $1', [id])
  ).rows[0].ciphertext;
  await navigate(page, /Ajustes|Configurações/);
  await page.getByPlaceholder('Sua senha mestra').fill(password);
  await page.getByPlaceholder('Nova senha mestra', { exact: true }).fill(newPassword);
  await page.getByPlaceholder('Repita a nova senha').fill(newPassword);
  await page.getByRole('button', { name: 'Atualizar senha mestra' }).click();
  await expect(
    page.getByText('Senha mestra alterada. As outras sessões foram encerradas.'),
  ).toBeVisible();
  expect(
    (await db.query('SELECT ciphertext FROM vault_items WHERE user_id = $1', [id])).rows[0]
      .ciphertext,
  ).toEqual(beforeChange);
  await page.getByRole('button', { name: 'Bloquear agora' }).click();
  await expect(page.getByRole('heading', { name: 'Cofre bloqueado' })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('bloqueado.png') });
  await page.getByPlaceholder('Sua senha mestra').fill(newPassword);
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await page.getByRole('button', { name: /TITULO-CANARIO-PRIVADO/ }).click();
  await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click();
  await expect(page.getByText(generated, { exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Excluir credencial' }).click();
  await expect(page.getByText('Seu cofre está pronto')).toBeVisible();
  await navigate(page, /Ajustes|Configurações/);
  await page.getByRole('button', { name: 'Sair da conta', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Entrar no cofre' })).toBeVisible();
  await expect(page.getByText('Sessão encerrada.', { exact: true })).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});

test('adulteração no PostgreSQL e troca de blobs aparecem bloqueadas na interface', async ({
  page,
}, info) => {
  const user = await seed(page.request);
  await login(page, user.email);
  await expect(page.getByRole('button', { name: /Credencial 000/ })).toBeVisible();
  const rows = (
    await db.query('SELECT * FROM vault_items WHERE user_id = $1 ORDER BY id', [user.id])
  ).rows;
  await db.query(
    'UPDATE vault_items SET ciphertext = set_byte(ciphertext, 0, get_byte(ciphertext, 0) # 1) WHERE id = $1',
    [rows[0].id],
  );
  await openVault(page);
  await page.getByRole('button', { name: /Item adulterado/ }).click();
  await expect(
    page.getByText('A verificação de integridade falhou. Nenhum conteúdo deste item será exibido.'),
  ).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('adulterado.png') });
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    await client.query('UPDATE vault_items SET iv = $2, ciphertext = $3 WHERE id = $1', [
      rows[0].id,
      rows[1].iv,
      rows[1].ciphertext,
    ]);
    await client.query('UPDATE vault_items SET iv = $2, ciphertext = $3 WHERE id = $1', [
      rows[1].id,
      rows[0].iv,
      rows[0].ciphertext,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  await openVault(page);
  await expect(page.getByRole('button', { name: /Item adulterado/ })).toHaveCount(2);
  await expect(page.getByText('SEGREDO-DO-ITEM-CANARIO')).toHaveCount(0);
});

test('conflito, item removido e sessão revogada têm recuperação na interface', async ({ page }) => {
  const user = await seed(page.request, 1);
  await login(page, user.email);
  await page.getByRole('button', { name: /Credencial 000/ }).click();
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await db.query('UPDATE vault_items SET version = version + 1 WHERE user_id = $1', [user.id]);
  await page.getByPlaceholder('Ex.: Meu e-mail').fill('Alteração local');
  await page.getByRole('button', { name: 'Salvar credencial' }).click();
  await expect(page.getByText('Conflito de versão. Recarregue o item.')).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Recarregar item' }).click();
  await expect(page.getByRole('heading', { name: 'Credencial 000', exact: true })).toBeVisible();
  await db.query('DELETE FROM vault_items WHERE user_id = $1', [user.id]);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Excluir credencial' }).click();
  await expect(
    page.getByText('Não foi possível acessar este item. A lista foi atualizada.'),
  ).toBeVisible();
  await expect(page.getByText('Seu cofre está pronto')).toBeVisible();
  await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1', [user.id]);
  await openVault(page);
  await expect(page.getByRole('button', { name: 'Entrar no cofre' })).toBeVisible();
  await expect(
    page.getByText('Sua sessão expirou. Entre novamente para abrir o cofre.'),
  ).toBeVisible();
  await expect(page.getByText('Credencial 000')).toHaveCount(0);
});

test('limpeza real do clipboard após 15 segundos', async ({ page, context }, info) => {
  test.skip(
    info.project.name !== 'chromium-desktop',
    'Permissões de clipboard concedidas pelo Chromium; bloqueio testado separadamente.',
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/login');
  await page.getByRole('button', { name: /Continuar sem conta/ }).click();
  await navigate(page, /Gerador/);
  await page.getByRole('button', { name: 'Copiar senha', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toBe('');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()), { timeout: 20_000 })
    .toBe('');
  await expect(page.getByText('Área de transferência limpa.', { exact: true })).toBeVisible();
});

test('login e abertura de 100 credenciais em até aproximadamente 2 segundos', async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== 'chromium-desktop',
    'Medição de referência no Chromium desktop, sem concorrência.',
  );
  test.setTimeout(120_000);
  const user = await seed(page.request, 100);
  const samples: number[] = [];
  for (let run = 0; run < 3; run++) {
    await page.goto('/login');
    await page.getByPlaceholder('voce@exemplo.com').fill(user.email);
    await page.getByPlaceholder('Sua senha mestra').fill(password);
    const start = performance.now();
    await page.getByRole('button', { name: 'Entrar no cofre' }).click();
    await expect(page.locator('.item-row')).toHaveCount(100);
    samples.push(Math.round(performance.now() - start));
    await navigate(page, /Ajustes|Configurações/);
    await page.getByRole('button', { name: 'Sair da conta', exact: true }).click();
    await expect(page.getByText('Sessão encerrada.', { exact: true })).toBeVisible();
  }
  const median = [...samples].sort((a, b) => a - b)[1];
  await info.attach('benchmark-100-items.json', {
    body: JSON.stringify({ samplesMs: samples, medianMs: median, targetMs: 2000 }),
    contentType: 'application/json',
  });
  console.log('RNF12:', JSON.stringify({ samplesMs: samples, medianMs: median }));
  expect(median).toBeLessThanOrEqual(2000);
});
