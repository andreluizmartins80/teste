# Cadastro de Clientes (Supabase)

Aplicação web simples para cadastrar, buscar, editar e excluir clientes, usando o
[Supabase](https://supabase.com) como banco de dados e login.

- **Front-end:** HTML + JavaScript puro, com [Vite](https://vite.dev) e `@supabase/supabase-js`
- **Campos:** nome, e-mail, telefone, CPF/CNPJ (com validação), endereço (CEP preenche o resto via ViaCEP) e observações
- **Segurança:** é preciso entrar com e-mail e senha; cada usuário só vê os próprios clientes (Row Level Security)

## Passo a passo

### 1. Criar o projeto no Supabase
1. Entre em <https://supabase.com> e crie uma conta (pode ser com o GitHub).
2. Clique em **New project**, dê um nome, crie uma senha para o banco e escolha a região **South America (São Paulo)**.
3. Espere uns 2 minutos até o projeto ficar pronto.

### 2. Criar a tabela
1. No menu lateral, abra **SQL Editor** → **New query**.
2. Copie todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql), cole e clique em **Run**.
3. Em **Table Editor** deve aparecer a tabela `clientes`.

### 3. Pegar a URL e a chave pública
1. Vá em **Project Settings** → **API** (ou **API Keys**).
2. Copie a **Project URL** e a chave **anon** / **publishable**.
   > ⚠️ Nunca use a chave `service_role` / `secret` neste app: ela ignora as regras de segurança.

### 4. Rodar o app no seu computador
Precisa do [Node.js](https://nodejs.org) 20.19 ou mais novo.

```bash
git clone https://github.com/andreluizmartins80/teste.git
cd teste
npm install
cp .env.example .env     # no Windows: copy .env.example .env
```

Abra o arquivo `.env` e cole a URL e a chave do passo 3. Depois:

```bash
npm run dev
```

Abra o endereço que aparecer (normalmente <http://localhost:5173>).

### 5. Criar seu usuário
Na tela de login, digite e-mail e senha e clique em **Criar conta**. Por padrão o Supabase
manda um e-mail de confirmação: clique no link e depois entre.

Esqueceu a senha? Na tela de login, clique em **Esqueci minha senha**, digite o e-mail e
abra o link que chegar. O app abre a tela **Criar nova senha**; depois de salvar, você já
entra direto. O link vale por pouco tempo e só uma vez (o Supabase manda poucos e-mails por
hora no plano grátis, então espere um pouco se pedir várias vezes).

Dica: depois de criar sua conta, se não quiser que outras pessoas criem contas, desligue em
**Authentication** → **Sign In / Providers** → **Allow new users to sign up**. Você pode
adicionar usuários à mão em **Authentication** → **Users** → **Add user**.

## Publicar no GitHub Pages (grátis)

O app fica em **https://andreluizmartins80.github.io/teste/**. O GitHub publica sozinho a
cada mudança na branch `main` (arquivo `.github/workflows/deploy.yml`).
O banco de dados e o login continuam no Supabase; o GitHub só hospeda as páginas.

1. **Secrets:** no repositório, abra **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret** e crie os dois, com os valores do passo 3 acima:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
2. **Ativar o Pages:** em **Settings** → **Pages**, em **Source** escolha **GitHub Actions**.
3. **Publicar:** abra a aba **Actions** → **Publicar no GitHub Pages** → **Run workflow**.
   Em 1 a 2 minutos o app estará no endereço acima.
4. **Supabase:** em **Authentication** → **URL Configuration**:
   - **Site URL:** `https://andreluizmartins80.github.io/teste/`
   - **Redirect URLs:** adicione `https://andreluizmartins80.github.io/teste/` e
     `http://localhost:5173/` (para continuar funcionando no seu computador).

> A chave anon fica visível no site publicado, e isso é normal no Supabase: quem protege
> os dados são as regras de acesso (RLS) do `schema.sql`. Por isso nunca use a chave
> `service_role` / `secret`.

## Estrutura
| Arquivo | O que faz |
|---|---|
| `.github/workflows/deploy.yml` | Publica o app no GitHub Pages |
| `supabase/schema.sql` | Tabela `clientes`, índices e regras de acesso (RLS) |
| `index.html` | Telas de login, lista e formulário |
| `src/main.js` | Login, listagem, busca, cadastro, edição e exclusão |
| `src/validacao.js` | Validação de CPF/CNPJ, e-mail, telefone e CEP |
| `src/supabase.js` | Conexão com o Supabase usando as variáveis do `.env` |

`npm test` roda os testes de validação.

## Quer que a equipe toda veja os mesmos clientes?
Hoje cada usuário vê só os clientes que ele cadastrou. Para todos os usuários logados
compartilharem a mesma lista, troque `(select auth.uid()) = user_id` por `true` nas quatro
políticas do `schema.sql` (e desligue o cadastro aberto de contas, como no passo 5).
