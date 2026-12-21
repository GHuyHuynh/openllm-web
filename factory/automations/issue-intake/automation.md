---
displayName: Labelled issue intake
triggers:
  - provider: github
    event: issue_labeled
    filter:
      repos:
        - GHuyHuynh/openllm-web
      labels:
        in:
          - factory
---
A maintainer added the `factory` label to a GitHub issue on
`GHuyHuynh/openllm-web`. Take it through the blueprint, starting at triage.
Post every update as a comment on the issue.
