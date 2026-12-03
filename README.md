# Biblioteca de Podcasts

O PodLab organiza áudios de apoio às aulas por curso, unidade curricular e tag. O professor publica arquivos exportados do NotebookLM e pode incluir capa, transcrição, materiais e links. Os estudantes podem ouvir, baixar e compartilhar episódios ou trilhas. Com uma conta, também podem salvar favoritos e retomar a reprodução.

## Desenvolvimento local

Requer Node.js **24** e npm. Execute os comandos na raiz do repositório.

```bash
npm ci
cp .env.example .env
```

Defina `ADMIN_EMAIL` e uma senha inicial forte em `ADMIN_PASSWORD` no arquivo `.env`. Para uma instalação local, o seed pode gerar uma senha aleatória se a variável estiver vazia. Nesse caso, execute o seed em um terminal privado para anotar a senha inicial.

```bash
npm run seed
npm run build
npm start
```

Abra http://localhost:3000. O seed cria as tabelas, o primeiro administrador e, com `DEMO_DATA=true`, três cursos, seis episódios fictícios, três tags e uma trilha. Os áudios de exemplo são amostras instrumentais. O seed pode ser repetido sem recriar dados excluídos. A aplicação usa SQLite e salva os arquivos em `data/uploads/` por padrão.

Para desenvolver com recarga automática, rode `npm run dev` para a API na porta 3000 e `npm run dev:ui` em outro terminal para a interface na porta 5173. O Vite redireciona `/api` para a porta 3000 nesse fluxo.

## Primeiro acesso

Visite `/admin` e use a conta criada pelo seed. Em **Minha conta**, troque a senha inicial. Em **Usuários**, o professor pode criar contas de aluno e de outros professores. Para exigir conta de aluno, configure `ACESSO_PUBLICO=false` e reinicie a aplicação.

No painel, crie o curso e a unidade curricular antes de cadastrar um episódio. É possível pré-visualizar o áudio, adicionar tags e materiais, salvar como rascunho ou oculto e escolher **Publicado** com uma data futura. O episódio fica disponível automaticamente na data configurada.

## Configuração

| Variável | Padrão / uso |
| --- | --- |
| `PORT` | `3000`. Porta do Node ou porta publicada no host pelo Compose. |
| `DATA_DIR` | `./data`. Diretório do banco e dos uploads. No Compose, usa `/app/data`. |
| `MAX_UPLOAD_MB` | `200` por arquivo. |
| `ACESSO_PUBLICO` | `true`. Use `false` para exigir login. |
| `SITE_NAME` | `Biblioteca de Podcasts`. Nome no cabeçalho, rodapé e título da página. |
| `ADMIN_EMAIL` | `professor@escola.com`. E-mail usado na criação inicial do administrador. |
| `ADMIN_PASSWORD` | Senha inicial, de 12 a 72 bytes. Defina antes do primeiro seed em produção. |
| `COOKIE_SECURE` | `false` no desenvolvimento HTTP. Configure `true` com HTTPS. |
| `TRUST_PROXY` | `false`. Use `true` quando o Nginx for o único proxy na frente do Node. |
| `DEMO_DATA` | `true`. Use `false` antes do primeiro seed para iniciar sem conteúdo fictício. |

## Frontend na Vercel

Use a raiz do repositório como **Root Directory** e deixe **Build Command** e **Output Directory** sob controle do `vercel.json`. O build usa a configuração de rotas da Vercel para publicar a interface e encaminhar `/api` ao backend.

1. Rode o serviço Node.js do PodLab em um servidor com HTTPS e armazenamento persistente para o banco SQLite e os áudios. O fluxo Docker abaixo publica a API e também pode servir a interface diretamente no mesmo domínio.
2. Confirme que `/api/config` nesse servidor retorna JSON. Configure o login de produção com `COOKIE_SECURE=true`.
3. Na Vercel, em **Settings → Environment Variables**, defina `PODLAB_BACKEND_ORIGIN` com a origem HTTPS do servidor, como `https://api.seu-dominio.com`, sem o sufixo `/api`. Se houver uma configuração manual de **Output Directory**, desative-a.
4. Faça um novo deploy e confirme que `/api/config` no domínio da Vercel retorna JSON e que `/catalogo` abre diretamente.

O build da Vercel exige essa variável. O Node grava o SQLite e os arquivos no volume do servidor da API.

## Deploy em VPS

1. Prepare Docker com o plugin Compose e Nginx. Copie `.env.example` para `.env`, configure o primeiro administrador, `DEMO_DATA=false`, `COOKIE_SECURE=true` e `TRUST_PROXY=true`.
2. Rode `docker compose up -d --build` e consulte `docker compose ps`. O Compose publica a aplicação em `127.0.0.1:3000` por padrão.
3. Configure o domínio e HTTPS no Nginx. Em um bloco HTTPS, direcione a aplicação para a porta do Compose e dimensione o corpo da requisição pelo total de arquivos que serão enviados juntos.

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 400m;
    proxy_read_timeout 300s;
    proxy_request_buffering off;
}
```

Se a VPS usar um proxy de saída com uma CA corporativa, passe o bundle de certificados confiáveis do host durante o build com `docker build --secret id=npm_ca,src=/etc/ssl/certs/ca-certificates.crt -t podlab-podlab .`. Em seguida, suba a imagem com `docker compose up -d --no-build`.

O Express responde a requisições parciais do áudio. Preserve os cabeçalhos HTTP de intervalo no proxy. O app usa senhas com bcrypt, sessões opacas em cookies HttpOnly, proteção de origem para mutações, consultas parametrizadas e limite de tentativas de login. O cadastro de aluno exige apenas nome, e-mail e senha.

## Backup e restauração

Faça a cópia do banco e dos uploads juntos. Para Docker, execute a partir da raiz do projeto. A parada do serviço mantém o banco e os arquivos consistentes durante a cópia.

```bash
docker compose stop podlab
docker compose run --rm --no-deps -T podlab tar -C /app/data -czf - . > "podlab-$(date +%F).tar.gz"
docker compose start podlab
```

No modo local, pare o Node e execute `tar -C data -czf podlab-backup.tar.gz .`, ajustando o diretório para `DATA_DIR`. Guarde os backups em local privado, pois incluem hashes de senha e dados de contas. Para restaurar no Docker, use um volume novo com o serviço parado e rode `docker compose run --rm --no-deps -T podlab tar -C /app/data -xzf - < podlab-backup.tar.gz`. Depois, suba o serviço. Mantenha o volume anterior até validar a cópia restaurada.

## Estrutura

- `backend/db.mjs` cria o esquema SQLite e concentra as operações transacionais.
- `backend/seed.mjs` cria a conta inicial e o conteúdo de demonstração.
- `backend/server.mjs` serve a API, os uploads autorizados e o build da aplicação.
- `frontend/src/` contém o catálogo, o player, as trilhas, a conta e a administração.

## Melhorias futuras

Importação em lote, transcrição automática, QR Code por episódio, feed RSS, comentários e suporte offline via PWA.

### Backup automático com teste de restauração

Em uma instalação Docker, execute `bash scripts/backup.sh /caminho/privado/backups`. O script pausa o serviço para copiar banco e arquivos no mesmo estado, reinicia o serviço se ele estava rodando e extrai o arquivo em um diretório temporário para testar a restauração. O teste verifica a integridade do SQLite, as chaves estrangeiras e os arquivos referenciados pelo banco. A cópia final só recebe o nome de backup depois que o teste passa.

Para rodar toda madrugada, adicione ao crontab da conta que pode operar o Docker. Ajuste os caminhos e use um destino privado, preferencialmente em outro disco ou servidor.

```cron
15 3 * * * /usr/bin/bash /srv/podlab/scripts/backup.sh /srv/backups/podlab
```

## Transcrições, importação e métricas

- A busca do catálogo inclui transcrições e mostra trechos correspondentes. Para incluir o salto no áudio, envie um arquivo WebVTT ou SRT no editor. Os tempos aparecem na página do episódio.
- Em **Podcasts → Importar em lote**, é possível revisar até 20 arquivos por vez, escolher unidade curricular e tags em comum e salvar os episódios como rascunhos. Se um arquivo falhar, os demais podem continuar. O botão de envio permite tentar novamente os itens que falharam.
- O painel exibe atividade por intervalo no horário de São Paulo. Uma reprodução conta como concluída quando o player toca pelo menos 90% do áudio. O relatório usa contagens agregadas e começa a registrar dados após a atualização.
- Os botões **QR Code** nas páginas de episódio e trilha geram e baixam um PNG com o endereço de compartilhamento atual. Use o domínio público ou institucional quando o QR Code for destinado aos alunos.

### Instalação automatizada em VPS

Aponte um registro DNS `A` para o IPv4 da VPS. Se houver registro `AAAA`, confirme que ele aponta para o IPv6 da mesma máquina. Libere as portas TCP 80 e 443 no firewall da VPS e do provedor. O instalador usa Caddy para emitir e renovar o certificado HTTPS, então essas portas precisam estar disponíveis.

Em uma VPS Ubuntu 24.04 ou 26.04, com `git`, `curl` e acesso administrativo:

```bash
git clone https://github.com/Djalmajunior23/podlab.git
cd podlab
bash scripts/install-vps.sh podcasts.seudominio.com professor@seudominio.com
```

O script instala Docker com Compose v2 quando necessário no Ubuntu. Em outras distribuições, pode usar uma instalação prévia do Docker Compose v2. Se ele precisar de privilégios administrativos, usa `sudo`.

Na instalação inicial, a senha aleatória fica no arquivo privado `.env`, na variável `ADMIN_PASSWORD`. Consulte-a localmente na VPS para entrar em `/admin` e troque-a em **Minha conta**. O script preserva um `.env` existente e os volumes de dados. O e-mail informado é usado na criação inicial da conta.

Para atualizar o sistema, rode `git pull --ff-only` na cópia da VPS e execute novamente o instalador com o mesmo domínio. Para inspecionar os serviços, use `docker compose -f docker-compose.yml -f deploy/vps.compose.yml ps`. O site, a API e o painel usam o mesmo domínio.
