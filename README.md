# Controle de Empenhos e Entregas (Supabase)

Aplicação web para controlar pregões, itens da ARP, empenhos e entregas, usando o
[Supabase](https://supabase.com) como banco de dados e login.

- **Front-end:** HTML + JavaScript puro, com [Vite](https://vite.dev) e `@supabase/supabase-js`
- **Pregão:** empresa, órgão, cidade, estado, nº e data do pregão (várias empresas)
- **Itens da ARP:** descrição, quantidade da ARP e valor unitário; mostra valor total e saldo da ARP
- **Empenhos:** nº, data e quantidade de cada item (um empenho pode ter vários itens)
- **Entregas:** data e quantidade por item do empenho; mostra o saldo do empenho (quantidade, R$ e %)
- Valores totais e saldos são calculados na hora, não ficam gravados
- **Relatórios:** resumo geral, saldo da ARP por item, empenhos com saldo a entregar, entregas por mês,
  valores por empresa e órgão e vigência das ARPs; filtros por empresa, órgão, pregão e período;
  exportação para Excel (.xlsx) e PDF
- **Segurança:** é preciso entrar com e-mail e senha; cada usuário só vê os próprios dados (Row Level Security)

## Passo a passo

### 1. Criar o projeto no Supabase
1. Entre em <https://supabase.com> e crie uma conta (pode ser com o GitHub).
2. Clique em **New project**, dê um nome, crie uma senha para o banco e escolha a região **South America (São Paulo)**.
3. Espere uns 2 minutos até o projeto ficar pronto.

### 2. Criar as tabelas
1. No menu lateral, abra **SQL Editor** → **New query**.
2. Copie todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql), cole e clique em **Run**.
3. Em **Table Editor** devem aparecer as tabelas `pregoes`, `itens`, `empenhos`, `empenho_itens` e `entregas`.
   > ⚠️ O `schema.sql` começa apagando a tabela antiga `clientes` (e os dados dela).
4. Se o banco foi criado antes de dezembro/2026, rode também [`supabase/vigencia-arp.sql`](supabase/vigencia-arp.sql)
   (só acrescenta o campo "Vigência da ARP até" ao pregão; não apaga nada).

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
| `supabase/schema.sql` | Tabelas, ligações entre elas e regras de acesso (RLS) |
| `index.html` | Telas de login, lista de pregões, detalhe e formulários |
| `src/main.js` | Login, pregões, itens, empenhos e entregas |
| `src/calculos.js` | Números no padrão brasileiro, totais e saldos |
| `src/supabase.js` | Conexão com o Supabase usando as variáveis do `.env` |

`npm test` roda os testes dos cálculos (com os números da planilha de exemplo).

## Quer que a equipe toda veja os mesmos dados?
Hoje cada usuário vê só o que ele cadastrou. Para todos os usuários logados
compartilharem os mesmos dados, troque `(select auth.uid()) = user_id` por `true` na política
criada no final do `schema.sql` (e desligue o cadastro aberto de contas, como no passo 5).
