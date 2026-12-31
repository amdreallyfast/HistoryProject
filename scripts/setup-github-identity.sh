#!/usr/bin/env bash
# Gives this repository's GitHub workflows an Azure identity for one site, so that no deployment
# token or test password has to be stored in GitHub (claudePlans/16). There is no password in it:
# Azure accepts GitHub's own short-lived proof of which repository and branch is running.
# Run it in Azure Cloud Shell (Bash), once for the test site and once for production:
#
#   bash setup-github-identity.sh test
#   bash setup-github-identity.sh production
#
# What it does (safe to re-run):
#   1. Creates a managed identity next to the site's Static Web App.
#   2. Lets only this repository's branches use it: test and main for the test site (the nightly
#      live tests run from main), only main for production.
#   3. Lets the identity manage that Static Web App and, for the test site, the test App Service,
#      where the live tests' password is set. Nothing else.
#   4. Prints the identity's client ID, which belongs in the workflows. It is not a secret.
#
# It needs the Owner role on the subscription, or Contributor plus User Access Administrator.

set -euo pipefail

REPO="amdreallyfast/HistoryProject"

case "${1:-}" in
    test) SITE="historyprojectswa-testing"; APP="historyprojectapi-testing"; NAME="histproj-test-github"; BRANCHES=(test main) ;;
    production) SITE="historyprojectswa"; APP=""; NAME="histproj-prod-github"; BRANCHES=(main) ;;
    *) echo "Say which site: bash $0 test|production" >&2; exit 1 ;;
esac

say() { printf '\n==> %s\n' "$*"; }

# grant <identity's principal ID> <role> <resource ID>
grant() {
    az role assignment create --assignee-object-id "$1" --assignee-principal-type ServicePrincipal \
        --role "$2" --scope "$3" --output none
}

say "Finding $SITE"
SITE_ID="$(az staticwebapp list --query "[?name=='$SITE'].id | [0]" --output tsv)"
[[ -n "$SITE_ID" ]] || {
    echo "This subscription has no Static Web App named $SITE. Choose another with: az account set --subscription <name>" >&2
    exit 1
}
GROUP="$(az staticwebapp list --query "[?name=='$SITE'].resourceGroup | [0]" --output tsv)"
if [[ -n "$APP" ]]; then
    APP_ID="$(az webapp list --query "[?name=='$APP'].id | [0]" --output tsv)"
    [[ -n "$APP_ID" ]] || { echo "This subscription has no App Service named $APP." >&2; exit 1; }
fi
echo "Found it in $GROUP"

say "Identity $NAME"
az provider register --namespace Microsoft.ManagedIdentity --wait
az identity create --name "$NAME" --resource-group "$GROUP" --output none
PRINCIPAL="$(az identity show --name "$NAME" --resource-group "$GROUP" --query principalId --output tsv)"
CLIENT="$(az identity show --name "$NAME" --resource-group "$GROUP" --query clientId --output tsv)"

for branch in "${BRANCHES[@]}"; do
    say "Accepting the branch $branch of $REPO"
    az identity federated-credential create --name "github-$branch" --identity-name "$NAME" --resource-group "$GROUP" \
        --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
        --subject "repo:$REPO:ref:refs/heads/$branch" --output none
done

say "Permissions"
grant "$PRINCIPAL" "Contributor" "$SITE_ID"
if [[ -n "$APP" ]]; then grant "$PRINCIPAL" "Website Contributor" "$APP_ID"; fi

say "Done. Give this line to Claude (it is not a secret):"
echo "$NAME client ID: $CLIENT"
