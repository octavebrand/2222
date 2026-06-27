import { defineConfig, loadEnv } from 'vite';
import Anthropic from '@anthropic-ai/sdk';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    base: './',
    plugins: [{
      name: 'terminus-proxy',
      configureServer(server) {
        server.middlewares.use('/api/terminus-chat', (req, res) => {
          if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }

          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', async () => {
            try {
              const { system, messages, turn, maxTurns } = JSON.parse(body);
              const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

              const fullSystem = `${system}\n\n[Échange en cours : ${turn}/${maxTurns}]`;

              const response = await client.messages.create({
                model: 'claude-haiku-4-5-20251001',
                max_tokens: 180,
                system: fullSystem,
                messages,
              });

              let text = response.content[0].text.trim();
              const win      = text.includes('[WIN]');
              const overheat = text.includes('[OVERHEAT]');
              text = text.replace(/\[WIN\]/g, '').replace(/\[OVERHEAT\]/g, '').trim();

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ text, win, overheat }));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          });
        });
      },
    }],
  };
});
