# Publicação do FinanFlow (produção)

Produção usa **Vercel** (site) e **Render** (API). O repositório é um monorepo e cada serviço aponta para a sua pasta. A Railway **não** é mais usada (o período de teste terminou).

## Site na Vercel

- Pasta raiz (Root Directory): `frontend`
- Instalação e build: definidos em `frontend/vercel.json` (`pnpm`), saída `dist`.
- **Não é preciso `VITE_API_URL` em produção.** O `vercel.json` repassa `/api/*` para `https://finanflow-api.onrender.com/api/*`, então o navegador conversa sempre com o próprio endereço do site (sem CORS entre domínios e com o cookie de sessão no mesmo endereço). `VITE_API_URL` serve só para o desenvolvimento local.
- Se o endereço da API mudar, altere o `destination` em `frontend/vercel.json`.

## API no Render

Definida em `render.yaml` (serviço `finanflow-api`, pasta `backend`, `node src/server.js`, verificação de saúde em `/api/health`, deploy automático a cada commit).

Variáveis obrigatórias (painel do Render, nunca no repositório):

- `MONGODB_URI`: conexão do MongoDB Atlas (com o nome do banco).
- `JWT_SECRET`: segredo aleatório com pelo menos 32 caracteres.
- `CORS_ORIGIN`: endereço **exato** do site, sem barra no final (hoje `https://vitalflow.ia.br`). O servidor confere o cabeçalho `Origin` em todo pedido que altera dados, inclusive os que passam pelo proxy da Vercel; um valor diferente do endereço real do site derruba login e cadastro com erro 403.
- `FRONTEND_URL`: o mesmo endereço do site; entra nos links de recuperação de senha e de convite.
- `ADMIN_EMAILS`: e-mails de administradores, separados por vírgula.

Opcionais: `RESEND_API_KEY` e `EMAIL_FROM` (e-mails de recuperação de senha); `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` (ver `GOOGLE-LOGIN.md`).

## Conferir depois de publicar

1. Abrir `https://finanflow-api.onrender.com/api/health`: deve responder `{"ok":true,"app":"FinanFlow API","database":"connected"}`.
2. Entrar no site e abrir o painel inicial; os cartões devem mostrar valores, não "Aguardando dados".
3. Fazer um cadastro ou login de teste para confirmar que o `CORS_ORIGIN` está certo.

## Plano gratuito do Render

Em plano gratuito a API **dorme quando fica ociosa** e a primeira chamada leva de 30 a 60 segundos. O app tenta de novo por até 60 segundos para leituras, mas escritas e o futuro assistente sofrem com a espera. Opções: um plano pago (recomendado quando houver mais usuários) ou um monitor externo chamando `/api/ready` a cada 10 minutos (gratuito, porém frágil).

## Como conferir qual versão está no ar
- **API (Render):** abra `https://vitalflow.ia.br/api/health`. O campo `commit` mostra os 7 primeiros caracteres do commit publicado (o Render informa `RENDER_GIT_COMMIT`). `null` significa que a API não é um deploy do Render com Git.
- **Site (Vercel):** abra `https://vitalflow.ia.br/version.json`. O campo `commit` vem de `VERCEL_GIT_COMMIT_SHA`.
- Compare com o último commit da `main` no GitHub. Se forem diferentes, o deploy está atrasado: veja o painel do Render (Events/Logs, procurando build com erro) e o da Vercel (domínio ligado ao projeto/branch de produção certo).
- As chaves `multiconta` e `assistente` são criadas (desligadas) a cada inicialização da API. Se o Admin → Recursos mostrar só 5 recursos, a API no ar é anterior a 27/11/2026.

## Deploy da API no Render (importante)
- O serviço `finanflow-api` foi criado a partir de uma **URL de repositório público**, sem conta do GitHub ligada ao Render. Segundo a documentação do Render, nesse caso o deploy automático **não existe**, mesmo que o painel mostre "Auto-Deploy: On Commit".
- **Deploy manual:** Render > finanflow-api > Manual Deploy > Deploy latest commit.
- **Deploy a cada merge (sem custo):** o workflow `Publicar API no Render` chama o Deploy Hook do serviço. Cadastre a URL do hook como segredo `RENDER_DEPLOY_HOOK_URL` no GitHub (Settings > Secrets and variables > Actions). Quem cadastra precisa ser administrador do repositório. Sem o segredo, o workflow falha em vermelho (verde = o Render recebeu o pedido).
- **Antes de tornar o repositório privado:** ligue o GitHub ao Render (Account Settings > GitHub) e reconecte o serviço, senão o Render deixa de conseguir baixar o código.
- Se um deploy novo falhar ao iniciar, o Render mantém a versão anterior no ar; olhe Deploys > Logs. A conferência `Conferir versão em produção` mostra qual commit está no ar.
