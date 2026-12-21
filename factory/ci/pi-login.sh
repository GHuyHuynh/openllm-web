#!/usr/bin/env bash
# Restore and save the factory's own pi login (ChatGPT subscription) on a CI runner.
#
# The OAuth access token lasts about an hour, and each refresh returns a new
# refresh token. A run that refreshes must save the new login back to the
# PI_AUTH_JSON secret, or the next run cannot sign in.
#
#   pi-login.sh restore   env: PI_AUTH_JSON, PI_DEVICE_ID
#   pi-login.sh save      env: GH_TOKEN (FACTORY_SECRETS_TOKEN), REPO
set -euo pipefail
AGENT=~/.pi/agent
STAMP=${RUNNER_TEMP:-/tmp}/pi-auth.sha

case ${1:-} in
  restore)
    : "${PI_AUTH_JSON:?PI_AUTH_JSON secret is not set: run factory/setup-wizard.sh}"
    : "${PI_DEVICE_ID:?PI_DEVICE_ID variable is not set: run factory/setup-wizard.sh}"
    mkdir -p "$AGENT" && chmod 700 "$AGENT"
    ( umask 077 && printf '%s' "$PI_AUTH_JSON" > "$AGENT/auth.json" )
    jq -n --arg id "$PI_DEVICE_ID" '{
      deviceId: $id, defaultProvider: "openai", defaultModel: "gpt-6.2-sol",
      defaultTools: ["+codemode"],
      enabledModels: ["openai/gpt-6.2-sol", "openai/gpt-6.3-astra"]
    }' > "$AGENT/settings.json"
    sha256sum "$AGENT/auth.json" | cut -d' ' -f1 > "$STAMP"
    pi auth check --provider openai   # refreshes the token if it has expired
    ;;
  save)
    [ -s "$AGENT/auth.json" ] || exit 0
    if [ "$(sha256sum "$AGENT/auth.json" | cut -d' ' -f1)" != "$(cat "$STAMP" 2>/dev/null)" ]; then
      gh secret set PI_AUTH_JSON -R "$REPO" < "$AGENT/auth.json"
      echo "PI_AUTH_JSON updated with the refreshed login."
    else
      echo "Login unchanged."
    fi
    rm -f "$AGENT/auth.json"
    ;;
  *) echo "usage: $0 restore|save" >&2; exit 2 ;;
esac
