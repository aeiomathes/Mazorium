# Deploying Mazorium to naturalpuzzles.com

Mazorium shares the Linode with the TradingAgents stack. That stack's Caddy serves every
site and imports `/etc/caddy/sites/*.caddy`; Mazorium joins its Docker network and adds one
site file. CI publishes the image to `ghcr.io/aeiomathes/mazorium` whenever `master` changes.

## One-time setup (on the server)

1. Check the shared network name (the compose file defaults to `tradingagents_default`):
   ```
   sudo docker network ls
   ```
   If it differs, put `SHARED_NETWORK=<name>` in `~/mazorium/.env`.
2. Let the server pull the image. Either make the package public (GitHub → profile →
   Packages → mazorium → Package settings → Change visibility; fine for a hobby app), or log in
   with a token that has `read:packages`:
   ```
   echo <token> | sudo docker login ghcr.io -u aeiomathes --password-stdin
   ```
3. Put the stack and the site file in place:
   ```
   mkdir -p ~/mazorium && cd ~/mazorium
   # copy deploy/docker-compose.prod.yml here (it defines the mazorium-data volume for /data), then:
   sudo cp naturalpuzzles.caddy /opt/caddy-sites/naturalpuzzles.caddy
   ```
4. Start it, then reload Caddy so it picks up the new site (use the Caddy container's name
   from `sudo docker ps`):
   ```
   sudo docker compose -f docker-compose.prod.yml pull
   sudo docker compose -f docker-compose.prod.yml up -d
   sudo docker exec <caddy-container> caddy reload --config /etc/caddy/Caddyfile
   ```

DNS for `naturalpuzzles.com` and `www.naturalpuzzles.com` must already point at the server
(both do); Caddy then gets the certificates on its own. An `api.naturalpuzzles.com` record is
not used: the app serves its JSON API at `/api/maze` on the main domain. Check `https://naturalpuzzles.com/healthz`.

## Updating

Merge to `master` and wait for CI to publish, then on the server:
```
cd ~/mazorium
sudo docker compose -f docker-compose.prod.yml pull && sudo docker compose -f docker-compose.prod.yml up -d
```
Every image is also tagged with its short commit id. To roll back, set
`MAZORIUM_TAG=<old-sha>` in `.env` and run the same two commands.
