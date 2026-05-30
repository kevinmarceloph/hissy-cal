#!/usr/bin/env bash
# Thin wrapper over the Render API for the HissyCal service.
#
#   Requires:  RENDER_API_KEY in the environment (see DEPLOY.md).
#   Override the service name with RENDER_SERVICE (default: hissycal).
#
# Usage:
#   scripts/render.sh status        # latest deploy status + live URL
#   scripts/render.sh deploy        # trigger a deploy of the current branch
#   scripts/render.sh logs [N]      # last N log lines (default 100)
#   scripts/render.sh token         # print the API_TOKEN env var value
#   scripts/render.sh url           # print the service URL
#   scripts/render.sh open          # open the service URL in a browser (macOS)
#   scripts/render.sh env           # list env vars (key = value)
set -euo pipefail

: "${RENDER_API_KEY:?Set RENDER_API_KEY (see DEPLOY.md)}"
SERVICE_NAME="${RENDER_SERVICE:-hissycal}"
API="https://api.render.com/v1"
AUTH=(-H "Authorization: Bearer $RENDER_API_KEY")

py() { python3 -c "$1"; }

# Resolve service id + ownerId once.
read -r SERVICE_ID OWNER_ID URL < <(
  curl -s "$API/services?name=$SERVICE_NAME&limit=1" "${AUTH[@]}" | py "
import sys,json
d=json.load(sys.stdin)
if not d: sys.exit('No Render service named \'$SERVICE_NAME\'')
s=d[0]['service']
print(s['id'], s['ownerId'], s.get('serviceDetails',{}).get('url',''))
"
)

cmd="${1:-status}"
case "$cmd" in
  status)
    curl -s "$API/services/$SERVICE_ID/deploys?limit=5" "${AUTH[@]}" | py "
import sys,json
print('service:', '$SERVICE_ID', '|', '$URL')
for d in json.load(sys.stdin):
    x=d['deploy']; c=x.get('commit',{})
    msg=(c.get('message','') or '').splitlines()[0][:60]
    print(x['status'].ljust(14), x.get('finishedAt') or x.get('createdAt',''), msg)
"
    ;;
  deploy)
    curl -s -X POST "$API/services/$SERVICE_ID/deploys" "${AUTH[@]}" \
      -H "Content-Type: application/json" -d '{}' | py "
import sys,json; x=json.load(sys.stdin); print('triggered deploy', x.get('id'), x.get('status'))
"
    ;;
  logs)
    N="${2:-100}"
    curl -s -G "$API/logs" "${AUTH[@]}" \
      --data-urlencode "ownerId=$OWNER_ID" \
      --data-urlencode "resource=$SERVICE_ID" \
      --data-urlencode "limit=$N" --data-urlencode "direction=backward" | py "
import sys,json
d=json.load(sys.stdin)
logs=d.get('logs', d) if isinstance(d,dict) else d
for l in (logs or []): print(l.get('timestamp','')[:19], l.get('message',''))
" || echo "(logs API returned an error — the dashboard Logs tab is the fallback)"
    ;;
  token) curl -s "$API/services/$SERVICE_ID/env-vars" "${AUTH[@]}" | py "
import sys,json; print(next((e['envVar']['value'] for e in json.load(sys.stdin) if e['envVar']['key']=='API_TOKEN'), '(not found)'))
" ;;
  url) echo "$URL" ;;
  open) open "$URL" ;;
  env) curl -s "$API/services/$SERVICE_ID/env-vars" "${AUTH[@]}" | py "
import sys,json
for e in json.load(sys.stdin): print(e['envVar']['key'], '=', e['envVar']['value'])
" ;;
  *) echo "unknown command: $cmd"; sed -n '2,20p' "$0"; exit 1 ;;
esac
