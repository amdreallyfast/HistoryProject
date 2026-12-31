#!/usr/bin/env bash
# Sets up the Azure Key Vault key that protects the login secrets (claudePlans/16).
# Run it in Azure Cloud Shell (Bash), once for the test site and once for production:
#
#   bash setup-key-vault.sh test
#   bash setup-key-vault.sh production
#
# What it does (safe to re-run):
#   1. Creates a key vault next to the site's App Service. Deleted keys can be recovered for
#      90 days, and nobody can shorten that (purge protection, which can't be turned off again).
#   2. Creates the key "login-secrets", which Azure rotates every 90 days. It never expires, and
#      Azure keeps the older versions. NEVER delete or disable one: data locked with it is lost.
#   3. Lets the site's App Service use the key, and nothing else in the vault.
#   4. Points the App Service at the key (setting Account__KeyVaultKey). This restarts the site.
#
# To rotate the key by hand, e.g. to check that nothing breaks:
#
#   bash setup-key-vault.sh test rotate
#
# It needs the Owner role on the subscription, or Contributor plus User Access Administrator.

set -euo pipefail

KEY="login-secrets"
API="2024-11-01"

case "${1:-}" in
    test) APP="historyprojectapi-testing"; SHORT="test" ;;
    production) APP="historyprojectapi"; SHORT="prod" ;;
    *) echo "Say which site: bash $0 test|production [rotate]" >&2; exit 1 ;;
esac
ACTION="${2:-setup}"
[[ "$ACTION" == setup || "$ACTION" == rotate ]] || { echo "Unknown action: $ACTION" >&2; exit 1; }

say() { printf '\n==> %s\n' "$*"; }

say "Finding $APP"
GROUP="$(az webapp list --query "[?name=='$APP'].resourceGroup | [0]" --output tsv)"
[[ -n "$GROUP" ]] || {
    echo "This subscription has no App Service named $APP. Choose another with: az account set --subscription <name>" >&2
    exit 1
}
APP_ID="$(az webapp show --name "$APP" --resource-group "$GROUP" --query id --output tsv)"
LOCATION="$(az webapp show --name "$APP" --resource-group "$GROUP" --query location --output tsv)"
IDENTITY="$(az webapp identity show --name "$APP" --resource-group "$GROUP" --query principalId --output tsv)"
[[ -n "$IDENTITY" ]] || { echo "$APP has no system-assigned managed identity." >&2; exit 1; }
echo "Found it in $GROUP ($LOCATION)"

# Vault names are shared by all of Azure, so this one ends in something only this app produces.
VAULT="histproj-$SHORT-$(printf '%s' "$APP_ID" | sha256sum | cut -c1-8)"
VAULT_ID="${APP_ID%/providers/*}/providers/Microsoft.KeyVault/vaults/$VAULT"
KEY_ID="$VAULT_ID/keys/$KEY"
KEY_URL="https://$VAULT.vault.azure.net/keys/$KEY"

if [[ "$ACTION" == rotate ]]; then
    say "Rotating $KEY in $VAULT"
    ME="$(az ad signed-in-user show --query id --output tsv)"
    ROLE="Key Vault Crypto Officer"
    # Removed again however this ends.
    trap 'az role assignment delete --assignee "$ME" --role "$ROLE" --scope "$KEY_ID" --output none' EXIT
    az role assignment create --assignee-object-id "$ME" --assignee-principal-type User \
        --role "$ROLE" --scope "$KEY_ID" --output none
    # A new permission takes a few minutes to work. Errors until then are expected, so they are
    # shown only if it never does.
    ERRORS="$(mktemp)"
    for attempt in {1..10}; do
        if VERSION="$(az keyvault key rotate --vault-name "$VAULT" --name "$KEY" --query key.kid --output tsv 2>"$ERRORS")"; then
            echo "The newest version is now $VERSION"
            exit 0
        fi
        echo "Waiting for your permission to take effect, which is normal. Trying again in 30 seconds ($attempt of 10)"
        sleep 30
    done
    cat "$ERRORS" >&2
    echo "Could not rotate the key. The message above says why." >&2
    exit 1
fi

say "Key vault $VAULT"
az provider register --namespace Microsoft.KeyVault --wait
if az keyvault show --name "$VAULT" --resource-group "$GROUP" --output none 2>/dev/null; then
    echo "It exists already"
else
    az keyvault create --name "$VAULT" --resource-group "$GROUP" --location "$LOCATION" --sku standard \
        --enable-rbac-authorization true --enable-purge-protection true --retention-days 90 --output none
    echo "Created"
fi

say "Key $KEY, rotated every 90 days"
# Creates the key only if it doesn't exist.
az rest --method put --url "https://management.azure.com$KEY_ID?api-version=$API" --output none --body '{
    "properties": {
        "kty": "RSA",
        "keySize": 2048,
        "keyOps": ["wrapKey", "unwrapKey"],
        "rotationPolicy": {
            "lifetimeActions": [{ "trigger": { "timeAfterCreate": "P90D" }, "action": { "type": "rotate" } }]
        }
    }
}'
ROTATION="$(az rest --method get --url "https://management.azure.com$KEY_ID?api-version=$API" \
    --query "properties.rotationPolicy.lifetimeActions[0].trigger.timeAfterCreate" --output tsv)"
[[ "$ROTATION" == P90D ]] || {
    echo "The key exists, but its rotation is '$ROTATION' instead of every 90 days. Nothing was changed on the site." >&2
    exit 1
}
echo "Ready"

say "Letting $APP use the key"
# This role allows reading the key's public half, locking and unlocking. Nothing else.
az role assignment create --assignee-object-id "$IDENTITY" --assignee-principal-type ServicePrincipal \
    --role "Key Vault Crypto Service Encryption User" --scope "$KEY_ID" --output none

CURRENT="$(az webapp config appsettings list --name "$APP" --resource-group "$GROUP" \
    --query "[?name=='Account__KeyVaultKey'].value | [0]" --output tsv)"
if [[ "$CURRENT" == "$KEY_URL" ]]; then
    say "$APP already uses the key"
else
    echo "Waiting three minutes for the permission to take effect"
    sleep 180
    say "Pointing $APP at the key"
    # No output: it would show every setting, including secret ones.
    az webapp config appsettings set --name "$APP" --resource-group "$GROUP" \
        --settings "Account__KeyVaultKey=$KEY_URL" --output none
fi

say "Done"
echo "Sign in to the site again. If the account menu shows no warning about login secrets, the key works."
echo "If it does show one, restart $APP in a few minutes and look again."
