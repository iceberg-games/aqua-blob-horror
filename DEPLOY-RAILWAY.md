# Deploy Aqua Blob Horror on Railway (Free plan, no credit card)
Branch `railway-deploy` = main + Dockerfile + railway.json. The game code is unchanged (same Node server, /ws, serves dist-local/).
Railway Free plan: $0, $5 usage/month, no card (https://docs.railway.com/pricing/free-trial). It sleeps when idle; an open WebSocket keeps it awake.

## One-time (needs a browser): sign up + authorize the CLI
1. `railway login --browserless` prints a URL and a pairing code.
2. In the browser open the URL, choose "Log in with email" (magic link sent to the inbox), click the link, enter the pairing code, approve.
   (Do NOT add a card. If a plan screen appears, pick Free.)

## Deploy (CLI, no GitHub needed)
```
cd /workspace/aquahorror-railway
railway init --name aqua-blob-horror          # creates the project
railway up --detach --service aqua-blob-horror # first run creates the service and uploads this folder (Dockerfile build)
railway domain                                 # generates https://<name>.up.railway.app
curl https://<name>.up.railway.app/health      # expect {"ok":true,...}
```
Redeploy after changes: `railway up --detach`.
