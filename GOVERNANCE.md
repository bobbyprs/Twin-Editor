# Governance

The aim is an editor that outlives any single company. Governance is open, merit-based and documented.

## Roles

| Role                                   | Who                                                     | Can                                                                 |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------- |
| **Contributor**                        | anyone who opens an issue or PR                         | propose changes, take part in RFCs                                  |
| **Triager**                            | nominated after sustained, helpful participation        | label and close issues, reproduce bugs                              |
| **Maintainer**                         | owns one or more areas (listed in `.github/CODEOWNERS`) | review and merge in their area, cut releases, vote on area RFCs     |
| **Security team**                      | 3–5 maintainers                                         | handle private reports, coordinate advisories                       |
| **Technical Steering Committee (TSC)** | 5–7 maintainers, elected                                | decide on core, governance, licensing and roadmap; resolve disputes |

### Becoming a maintainer

An existing maintainer nominates someone after roughly 3 months of sustained, high-quality contribution to an area. The nomination is confirmed by lazy consensus of that area's maintainers over 7 days. Maintainers who have been inactive for 6 months move to _emeritus_ and can return at any time.

### TSC

- Members serve 1-year terms, elected by maintainers in staggered elections.
- **No more than 2 seats (or one third) may be held by employees of the same organization.** This keeps the project from being captured by one company.
- Meetings are public and their notes are published in `governance/meetings/`.

## Decision making

1. **Lazy consensus** is the default. A proposal passes if nobody objects within the review window (3 days for PRs, 7 days for RFCs).
2. If consensus fails, the relevant maintainers vote by simple majority.
3. **TSC vote** (two-thirds majority) is required for changes to: core public APIs after 1.0, the document schema, this file, the license, and adding or removing packages.

## Openness and neutrality commitments

- **License**: Apache-2.0, permanently. Relicensing would need a TSC supermajority _and_ could not remove rights from existing releases. There is no CLA.
- **No paid-only features in this repository.** Companies may sell hosting, support or services, but everything in the repo is open and self-hostable.
- **No mandatory telemetry**, ever. Any opt-in telemetry must be documented, off by default, and self-hostable.
- **Trademark**: the project name and logo are held by the project (or a neutral foundation once one is chosen), not by a company.

## Funding

Donations go through Open Collective and are spent transparently: CI, security audits, accessibility audits, contributor stipends. Sponsorship does not buy roadmap control.

## Foundation path

Once there are at least 3 organizations each employing an active maintainer, the TSC will propose joining a neutral foundation (for example the OpenJS Foundation) to hold trademarks and infrastructure.

## Code of Conduct enforcement

A moderation team (at least 2 people, at least one outside the TSC) handles reports privately, as described in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
