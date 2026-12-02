#!/usr/bin/env bash
# Reference only (the setup was finally done in the Cloud console on 2 Dec 2026: project exotic-fish-cabo-seo, pool
# github, provider fish-cabo-site, service account efc-search-console, Search Console user "Accès total").
# One-time Google Cloud setup for .github/workflows/google-search-console.yml — run in Google Cloud Shell by the owner's account.
# Creates NO key: GitHub Actions signs in through Workload Identity Federation, restricted to this repository, the main
# branch and that single workflow file. Idempotent (safe to run again). Prints only public identifiers.
set -euo pipefail
REPO=ltronelmx-alt/fish-cabo-site
WF="$REPO/.github/workflows/google-search-console.yml@refs/heads/main"
PID=$(gcloud projects list --filter='name:"Exotic Fish Cabo SEO"' --format='value(projectId)' | head -1)
if [ -z "$PID" ]; then PID="efc-seo-$(date +%s | tail -c 7)"; gcloud projects create "$PID" --name="Exotic Fish Cabo SEO"; fi
gcloud config set project "$PID" >/dev/null
PNUM=$(gcloud projects describe "$PID" --format='value(projectNumber)')
echo "project: $PID ($PNUM)"
gcloud services enable searchconsole.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
SA="efc-search-console@$PID.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || gcloud iam service-accounts create efc-search-console --display-name="Exotic Fish Cabo - Search Console (GitHub Actions)"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe fish-cabo-site --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc fish-cabo-site --location=global --workload-identity-pool=github \
    --display-name="fish-cabo-site" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.workflow_ref=assertion.workflow_ref" \
    --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='$WF'"
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PNUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null
echo "RESULT_PROVIDER=projects/$PNUM/locations/global/workloadIdentityPools/github/providers/fish-cabo-site"
echo "RESULT_SA=$SA"
echo "SETUP OK — no key was created."
