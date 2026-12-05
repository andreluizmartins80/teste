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

Dica: depois de criar sua conta, se não quiser que outras pessoas criem contas, desligue em
**Authentication** → **Sign In / Providers** → **Allow new users to sign up**. Você pode
adicionar usuários à mão em **Authentication** → **Users** → **Add user**.

## Publicar na internet (opcional)
`npm run build` gera a pasta `dist/`, que pode ser hospedada de graça em Vercel, Netlify ou
Cloudflare Pages. Configure lá as mesmas variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
e, no Supabase, adicione o endereço do site em **Authentication** → **URL Configuration** → **Site URL**.

## Estrutura
| Arquivo | O que faz |
|---|---|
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
