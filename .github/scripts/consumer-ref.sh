#!/bin/bash
# The branch of REPOSITORY that CI tests this core with: BRANCH, or main where
# BRANCH is gone, as after it landed. Fails where GitHub does not answer
set -euo pipefail
found=$(git ls-remote --heads "https://github.com/$REPOSITORY" "refs/heads/$BRANCH")
if [ -n "$found" ]; then
  ref=$BRANCH
else
  ref=main
  echo "::warning::$REPOSITORY has no branch $BRANCH, so its main is tested"
fi
echo "$REPOSITORY $ref"
echo "ref=$ref" >> "$GITHUB_OUTPUT"
