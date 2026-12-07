# SBC Security 360 — operational standard
Status: foundation, not production certification. Owner approval required for authentication, session revocation, migrations, firewall, DNS and provider changes.

## Staff requirements
- Use individual accounts, strong unique passwords and MFA/passkeys where supported. Never share verification codes or credentials.
- Verify password resets, banking changes, discounts and payment requests via an independently established channel. AI-generated voice and messages are not proof of identity.
- Use fictional data for training. Never send customer credentials, payment card data or secrets to chat tools or messaging apps.
- Report suspicious links, unexpected MFA prompts, account changes or data exports immediately. Do not delete evidence or click the suspicious link.
- Owner reviews minimum access and offboarding. Use provider-supported session revocation; no automatic lockout introduced by this release.

## Release acceptance
1. Verify staging owner access and unauthorized/other-role denial; confirm tenant isolation.
2. Review actual dependency audit, secret-scanning configuration and authentication tests for exact release.
3. Verify encrypted backups and isolated restoration, provider MFA and edge configuration independently.
4. Test payment signature validation and incident response procedures.
5. No unresolved high-risk defect may be silently waived. Required branch protection and external provider settings need owner verification.
6. Audit each other SBC property independently; Command Center evidence cannot certify Office Box, public websites or Project Zero.
