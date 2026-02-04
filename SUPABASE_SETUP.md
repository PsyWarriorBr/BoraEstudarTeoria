# Configuração do Supabase

Siga os passos abaixo para configurar o backend no Supabase.

## 1. Criar Projeto
1. Acesse [database.new](https://database.new) e crie um novo projeto.
2. Defina uma senha forte para o banco de dados.
3. Aguarde o provisionamento.

## 2. Configurar Banco de Dados (SQL Editor)
Vá até a aba **SQL Editor** no painel do Supabase, crie uma nova query e cole o seguinte código para criar a tabela de perfis e configurar a segurança (RLS):

```sql
-- Cria a tabela de perfis vinculada ao usuário do Auth
create table profiles (
  id uuid references auth.users on delete cascade not null primary key,
  display_name text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Habilita Row Level Security (RLS)
alter table profiles enable row level security;

-- Política: Usuário pode ver apenas seu próprio perfil
create policy "Users can view own profile" on profiles
  for select using (auth.uid() = id);

-- Política: Usuário pode inserir seu próprio perfil (necessário no cadastro)
create policy "Users can insert own profile" on profiles
  for insert with check (auth.uid() = id);

-- Política: Usuário pode atualizar apenas seu próprio perfil
create policy "Users can update own profile" on profiles
  for update using (auth.uid() = id);
```

Clique em **Run** para executar.

## 3. Pegar Credenciais
Vá em **Project Settings** (ícone de engrenagem) -> **API**.
Copie os valores:
- **Project URL**
- **anon public** (API Key)

## 4. Configurar Variáveis de Ambiente

### No Desenvolvimento Local (.env)
Crie um arquivo `.env` na raiz do projeto (se não existir) e adicione:

```env
VITE_SUPABASE_URL=sua_url_do_projeto
VITE_SUPABASE_ANON_KEY=sua_chave_anon_public
```
*Nota: Se estiver usando Expo sem Vite, o código também busca por `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`.*

### No Netlify
1. Vá no painel do seu site no Netlify.
2. Acesse **Site configuration** -> **Environment variables**.
3. Adicione as mesmas variáveis:
   - Key: `VITE_SUPABASE_URL`, Value: `...`
   - Key: `VITE_SUPABASE_ANON_KEY`, Value: `...`
4. Faça um novo deploy (Trigger deploy) para as alterações surtirem efeito.

## 5. Testar
1. Rode o projeto (`npm run start` ou `npm run web`).
2. Tente criar uma conta na aba "Criar conta".
3. Se tudo estiver correto, você será logado e verá a tela principal.
4. Verifique no Supabase (Table Editor -> profiles) se o registro foi criado.
