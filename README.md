# Robô de WhatsApp SÓ10 (Kranio Lab)

Sem IA paga: interpreta texto livre com regras para o cardápio do dia, sempre pede confirmação,
passa para uma pessoa em áudio/foto/dúvida e se cala enquanto a equipe responde.

## Testar a lógica (sem WhatsApp)
    node test.js

## Subir na VPS (Docker)
    git clone <repositório> so10-bot && cd so10-bot
    cp .env.example .env      # colocar a SUPABASE_SERVICE_KEY (nunca no navegador)
    docker compose up -d --build
    docker compose logs -f    # aparece o QR code: WhatsApp > Aparelhos conectados > Conectar

Não abre portas, então não conflita com o outro bot da VPS. A sessão fica no volume `so10-auth`.

## Regras do robô
- Só responde quem escreveu primeiro. Não faz disparo em massa.
- Preço e cardápio vêm sempre do banco (função create_order); o robô nunca calcula preço final.
- Pedido de 15+ marmitas, áudio, figurinha, foto, "atendente" ou 2 mensagens não entendidas: vai para a tela Atendimento.
- Se a equipe responder pelo celular, o robô fica 2 h quieto naquela conversa.
- Avisa o cliente (que pediu pelo WhatsApp): taxa definida + chave Pix, Pix recebido, pedido pronto, saiu para entrega.

## Modo observador (padrão)
Modo "observar" (botão na aba **Conversas** da equipe, chave `bot_mode`): o robô só lê. Não responde, não cria pedido, não abre atendimento.
Ele grava tudo na tabela `bot_log` (cliente, o que o robô responderia, o que a equipe respondeu) e a tela
**Conversas** da área da equipe mostra lado a lado. Para ligar de verdade: botão "Ligar atendimento" na mesma aba.

## No Windows
O mesmo código roda no computador da loja (`node index.js`), imprime as comandas direto na térmica e abre um painel em http://127.0.0.1:3210. Os dados ficam em `../dados`. Nunca deixe duas cópias atendendo ao mesmo tempo.
