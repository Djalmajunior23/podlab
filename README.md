# podlab
A Biblioteca de Podcasts centraliza em um único endereço os áudios de apoio às aulas. Cada podcast fica vinculado a um curso e a uma unidade curricular, com descrição, tags, transcrição e materiais complementares. O aluno encontra o que precisa pela busca ou pelos filtros, escuta no player do próprio site e baixa o arquivo para ouvir offline.

#✨ Funcionalidades
Para os alunos
Catálogo em cards com capa, título, duração, curso/UC e data
Busca por título, tema, tag ou palavra da descrição
Filtros por curso, unidade curricular, tag e data; ordenação por recentes, mais ouvidos ou ordem alfabética
Player integrado com play/pause, barra de progresso, velocidade (0.75x a 2x), volume e avançar/voltar 15 s
Download do áudio original
Transcrição/resumo e materiais anexos (PDF, slides, links)
Playlists (trilhas) com sequência de podcasts
Favoritos e retomada de onde parou (com login)
Link direto para compartilhar cada podcast ou playlist
Para o professor (painel administrativo)
CRUD completo de podcasts, cursos, unidades curriculares, tags e playlists
Upload de áudio (MP3, M4A, WAV, OGG) com barra de progresso
Status de publicação: rascunho, publicado ou oculto, com agendamento
Anexo de materiais complementares e da fonte usada no NotebookLM
Estatísticas de reproduções e downloads
Gestão de usuários

#🛠️ Tecnologias

Camada	Tecnologia
Front-end	React, TypeScript, Tailwind CSS
Back-end	Node.js, TypeScript (Express ou Fastify)
Banco de dados	PostgreSQL (ou SQLite para versão simples) com Prisma
Armazenamento	Disco local do servidor ou S3 compatível
Autenticação	JWT em cookies httpOnly
Deploy	Docker, docker-compose e Nginx

#📁 Estrutura do projeto
biblioteca-podcasts/
├── backend/
│   ├── prisma/            # schema e seed do banco
│   ├── src/
│   │   ├── routes/        # rotas da API
│   │   ├── controllers/
│   │   ├── middlewares/   # autenticação, upload, validação
│   │   └── server.ts
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/         # catálogo, podcast, playlists, admin
│   │   ├── components/    # player, cards, filtros
│   │   └── main.tsx
│   └── Dockerfile
├── uploads/               # áudios e capas (volume persistente)
├── docker-compose.yml
├── .env.example
└── README.md

#✅ Pré-requisitos
Node.js 20 ou superior
Docker e Docker Compose (para rodar em contêiner)
PostgreSQL 15 ou superior (caso rode sem Docker)
🚀 Como rodar localmente
bash
# 1. Clonar o repositório
git clone https://github.com/SEU-USUARIO/biblioteca-podcasts.git
cd biblioteca-podcasts

# 2. Criar o arquivo de variáveis de ambiente
cp .env.example .env
# edite o .env com seus valores

# 3. Subir tudo com Docker
docker compose up -d --build

# 4. Criar as tabelas e os dados de exemplo
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npx prisma db seed

Acesse:

Site: http://localhost:3000
API: http://localhost:4000
Sem Docker
bash
# Back-end
cd backend
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev

# Front-end (em outro terminal)
cd frontend
npm install
npm run dev

#⚙️ Variáveis de ambiente
Variável	Descrição	Exemplo
DATABASE_URL	String de conexão do PostgreSQL	postgresql://user:senha@db:5432/podcasts
JWT_SECRET	Chave para assinar os tokens	uma-chave-longa-e-aleatoria
PORT	Porta da API	4000
FRONTEND_URL	URL do site (CORS)	http://localhost:3000
UPLOAD_DIR	Pasta dos áudios e capas	./uploads
MAX_UPLOAD_MB	Tamanho máximo do upload	200
STORAGE_DRIVER	local ou s3	local
ACESSO_PUBLICO	true libera o catálogo sem login	true
ADMIN_EMAIL	E-mail do primeiro administrador	professor@escola.com
ADMIN_PASSWORD	Senha inicial do administrador	trocar-no-primeiro-acesso

#👤 Primeiro acesso do administrador

O seed cria o usuário definido em ADMIN_EMAIL e ADMIN_PASSWORD. Entre em /admin, faça login e troque a senha imediatamente.

#🎙️ Como publicar um podcast
No NotebookLM, gere o áudio (Audio Overview) e baixe o arquivo.
Entre no painel administrativo e clique em Novo podcast.
Envie o áudio e preencha título, descrição, curso, unidade curricular e tags.
(Opcional) Cole a transcrição, envie a capa e anexe materiais de apoio.
Escolha Publicado (ou Rascunho) e salve.
🌐 Deploy em VPS
bash
# No servidor
git clone https://github.com/SEU-USUARIO/biblioteca-podcasts.git
cd biblioteca-podcasts
cp .env.example .env   # configure para produção
docker compose -f docker-compose.yml up -d --build

Recomendações:

Use Nginx como proxy reverso e configure HTTPS com Certbot (Let's Encrypt)
Ajuste client_max_body_size no Nginx para comportar os uploads
Habilite suporte a Range requests para o áudio carregar e avançar rápido
Use senhas fortes e um JWT_SECRET único

#💾 Backup
bash
# Banco de dados
docker compose exec db pg_dump -U user podcasts > backup_$(date +%F).sql

# Áudios e capas
tar -czf uploads_$(date +%F).tar.gz uploads/

Agende esses comandos com cron e guarde as cópias fora do servidor.

#🔒 Segurança
Senhas armazenadas com hash (bcrypt/argon2)
Validação de tipo e tamanho dos arquivos no servidor
Proteção contra CSRF, XSS e SQL injection
Limite de tentativas de login
Coleta mínima de dados dos alunos, em conformidade com a LGPD
⚖️ Direitos de uso

O áudio é gerado a partir das fontes enviadas ao NotebookLM. Antes de publicar, confirme que você pode redistribuir esse conteúdo aos alunos.

🗺️ Melhorias futuras
Transcrição automática
QR Code por podcast
Feed RSS para apps de podcast
Comentários e avaliações
Versão PWA para ouvir offline
🤝 Contribuição
Faça um fork do projeto
Crie uma branch: git checkout -b minha-melhoria
Faça o commit: git commit -m "Adiciona minha melhoria"
Envie: git push origin minha-melhoria
Abra um Pull Request
📄 Licença

Distribuído sob a licença MIT. Veja o arquivo LICENSE para mais detalhes.

Desenvolvido para apoiar o aprendizado dos alunos com conteúdo em áudio, acessível a qualquer hora e lugar. 🎓
