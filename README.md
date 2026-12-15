<p align="center">
  <img src="docs/assets/showcase/en/web-light.jpg" alt="Finora Personal Finance — English web overview with fictional demonstration data" width="100%" />
</p>

<h1 align="center">Finora · Personal Finance</h1>
<p align="center"><strong>Turn everyday receipts into a clearer picture of your money.</strong></p>
<p align="center">Scan a purchase. Understand your spending. Plan what comes next.<br />A shared finance workspace that runs on your own server.</p>

<p align="center">
  <a href="https://github.com/gadmin2151/Finora/actions/workflows/ci.yml"><img src="https://github.com/gadmin2151/Finora/actions/workflows/ci.yml/badge.svg" alt="Server and web CI" /></a>
  <a href="https://github.com/gadmin2151/Finora/actions/workflows/android.yml"><img src="https://github.com/gadmin2151/Finora/actions/workflows/android.yml/badge.svg" alt="Android CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-82ddb5?labelColor=183b30" alt="MIT license" /></a>
  <a href="android/README.md"><img src="https://img.shields.io/badge/Android-8%2B-82ddb5?labelColor=183b30" alt="Android 8 and newer" /></a>
  <a href="docs/DEPLOYMENT.md"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-82ddb5?labelColor=183b30" alt="Docker for amd64 and arm64" /></a>
</p>

<p align="center">
  <a href="#get-started"><strong>Get started</strong></a> &nbsp;·&nbsp;
  <a href="android/README.md"><strong>Download Android</strong></a> &nbsp;·&nbsp;
  <a href="docs/SHOWCASE.md#en">Screenshot gallery</a> &nbsp;·&nbsp;
  <a href="README.ru.md">Русский</a>
</p>

---

## Account security in 1.24 · 15 December 2026

Open **Profile → Active sessions** on the website or Android to check where you are signed in. End one other session or all others with confirmation. Web tabs clear private cached data when the session changes. On Android 13 and newer Finora disables saved Recents screenshots. The launcher can still show the live window during app switching.

[Android 1.24.0 APK (code 38)](https://finora.gadmin.work/assets/mobile/finora-1.24.0.apk) · [Update instructions for older versions](docs/ANDROID-UPDATES.md) · [Security review and API changes](docs/AUDIT-2026-12.md)

## Receipt discounts and categories in 1.23 · 28 November 2026

The website and Android 1.23.0 are live. A verified encrypted backup covers the database and receipt files. The migration added discount fields, and the existing financial records matched their pre-migration checksums.

Enter a receipt-wide percentage or fixed amount in the receipt currency. A 250 MDL basket with a 20 MDL discount charges 230 MDL. Finora distributes the saving across items so category totals reflect what you paid. On the web, use **Receipt discount** when entering or reviewing a receipt. On Android, authors can also delete their own unconfirmed receipt from its detail screen. Organization administrators can delete any unconfirmed receipt in the selected organization.

The receipt list's category filter matches individual products, including those in mixed baskets. Motor oil marked `5W-30` belongs in **Автомобиль**. To reclassify earlier purchases, an organization administrator can open **Settings → Categories and rules → Recategorize receipts** on the website.

**Moving from 1.22 or earlier requires a fresh install.** Before uninstalling, send any phone-only photo drafts, save unfinished manual receipts and confirm they appear on the website. Android removes local drafts and the saved login during uninstall. Install the 1.23 APK and sign in to the same server and organization to see your server-side receipts. [Android 1.23.0 APK (code 37)](https://finora.gadmin.work/assets/mobile/finora-1.23.0.apk) · [Signing and installation details](docs/ANDROID-UPDATES.md).

## Required expenses and debt cards · 12 October 2026

**The website and Android 1.22.0 (`versionCode 36`) are published.** Paid recurring expenses now appear as marked manual receipts in category details and purchase statistics, including historical payments without charging them again. Open a debt card to view receipt-style movements with amounts, times and comments, and add a comment when increasing or repaying it. [Download APK](https://finora.gadmin.work/assets/mobile/finora-1.22.0.apk) · [Checks and deployment](docs/REQUIRED-EXPENSES-DEBT-122.md).

## Previous debt-history release · 12 October 2026

**The website and Android 1.21.0 (`versionCode 35`) are published.** Each debt now has its advances and repayments, with the remaining balance after every entry; history remains available after payoff. [Download the signed APK](https://finora.gadmin.work/assets/mobile/finora-1.21.0.apk) · [Verification and deployment](docs/DEBT-HISTORY-121.md). Existing financial records and the database schema were preserved.

## Previous release checkpoint · 10 October 2026

**Android 1.20.0 (`versionCode 34`) is published**, and API/worker now run the system-settings source `b3ee1e95c120a3a8f76a13997c938f9fc86f8a07` built on the 1.18 baseline. [Download the signed APK](https://finora.gadmin.work/assets/mobile/finora-1.20.0.apk). A full HTTPS GET verified SHA-256 `5ec789d5d5b4de81b54156b86dfb733052586c8ce57f0f11f74927ccaba400e5`. The existing signer and previous APKs are retained.

Android 1.20 fixes app-update notification preferences that previously exited before PUT after session fencing. Actual UI tap → authenticated HTTP PUT → independent database read → reload/new Host passed, alongside category/master preservation, errors/retry, permissions and organization/logout fencing (3 emulator HTTP tests). Signed upgrade 1.19→1.20 passed; 236 unit tests, release lint with zero errors. The Android 1.20 fix itself required no backend patch, family preference writes or push sends. [Root cause and evidence](docs/ANDROID-PUSH-PREFERENCES-120.md).

Android 1.19 improves notification switch visibility, labelled touch targets, small-screen wallet/navigation and scrollable financial confirmations. Verification: 235 unit tests and 36 focused emulator checks passed; 57 final large-font screenshots reviewed. The screenshot matrix ended without a passing instrumentation summary due to lifecycle teardown; physical-device coverage remains pending. Exact signed upgrade 1.18→1.19 and offline startup passed. Backend validation below belongs to the earlier 1.18 release. No push was sent or release attestation created for 1.19. [UI scope, screenshots and limits](docs/ANDROID-UI-UX-119.md).

Notifications now cover fresh receipts created by other participants and verified published APK updates. Authors, historical receipts and reprocessing are excluded. Enable receipt preferences in each desired organization, optionally all-organization receipt delivery, and separately app updates under **Profile → Notifications**. Taps open authenticated native screens; downloading/installing remains explicit. Legacy installations with unknown versions are skipped until upgraded. [Contract and limits](docs/PUSH-RECEIPTS-AND-UPDATES.md).

Current runtime identity is verified through config digest `sha256:c4d78a39ee6237fc8f7421c5addc2287392781131976e581b22f887c986e0bc8`, ordered layers and source SHA-256 `9d4ec270c75381394ca80a3f8537802835ed791118d172a868d7db9abd79b590`. Additive schema `d81ac57e09f2` is applied. System settings verification: 608 PostgreSQL backend tests, 37 web tests and nine viewport/theme screenshots; actual save/reload/restart was checked on an isolated fixture. [Current deployment evidence](docs/SYSTEM-SETTINGS-DEPLOYMENT.json). Existing financial data, documents, currencies, private configuration and FCM mount were preserved after a verified encrypted backup. Server checkout remains `8329916`; inherited OCI labels do not identify this release.

Historical 1.18 image validation: **554 passed, 18 skipped**; targeted regression **116 passed**; Android **235 unit tests and 38 emulator tests**. Signed build/lint, upgrade from 1.17, offline launch, ML Kit/OpenCV and public APK hash passed. Independent PostgreSQL migration checks preserved all 24 existing table schemas/values; its full suite passed 571 tests. These new notification types have not been tested on a physical phone; no real test push was sent for this release.

The 1.16 baseline remains: Android **1.16.0 / code 30** adds native payments, category budgets/copy, expense and transfer history, account management, monthly reports/purchases and four appearance choices. Financial AI navigation stays in the APK; unresolved ledger/account/payment writes retain durable protection. Template update/delete, refund/splits, advanced report filters/export and AI entity selection remain incomplete. [Release scope and limits](android/README.md#1160--нативные-платежи-бюджеты-и-операции).

The **current wallet** includes debt repayments and shows balances separately from monthly income. Adjust an account with an auditable add/subtract/set action, and open spending categories to explore their receipt items. [Wallet and chat guide →](docs/WALLET.md)

**Know who added each receipt.** Filter receipts and purchases by their author, and compare category spending for each participant. Missing item categories are assigned when you confirm a manual or corrected receipt; your explicit category choices stay intact. [Receipt authors and categories →](docs/RECEIPT-AUTHORS.md)

**Debt cards · 1.22.** Open a debt to see its advances and repayments, recorded time, comments and running balance. Repay or increase the debt directly inside its card; closed debts retain their history. [Behavior and compatibility →](docs/REQUIRED-EXPENSES-DEBT-122.md)

## Cash and cards: your choice

Choose **Settings → Money tracking** on the web, or **profile → Money tracking** on Android. **All together** merges every MDL account into the primary account: opening balances are added, transactions, receipts and plans are reassigned, and the empty source accounts are removed. Amounts, categories and receipt originals stay intact. New transactions use the single account. Switch to separate mode to create new accounts; the merged history stays on the primary account. Existing foreign-currency accounts remain separate without automatic conversion.

Use **Set current balance** on Overview or Accounts to enter how much you actually have now. Future transactions change that balance. The difference is an auditable correction rather than monthly income or expense; opening balances and transaction history are not overwritten.

## Make the little purchases add up to insight

A bank balance tells you how much is left. Finora helps you understand **what you bought, where the money went, and what is still coming up**. Keep the receipt, explore the items behind the total, and share the same picture with your household or team.

|                                 | What you can do                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **📷 Capture without retyping** | Scan a receipt QR, upload photos, or capture a long receipt from top to bottom on Android. Review the recognized items and total before confirming a mobile import.       |
| **🧾 Go beyond the total**      | Search purchases by name, category, store, date, account, currency or unit. Compare prices paid across your own receipts. Keep the original images alongside the results. |
| **💸 See the whole month**      | Track income, expenses, accounts, transfers, refunds, budgets and scheduled bills. Separate recurring income from occasional payments.                                    |
| **🤝 Keep debts clear**         | Record money lent or borrowed, repay part or all of it, and add to an existing debt. Each movement keeps its account, date and history. Available on web and Android.     |
| **✨ Ask better questions**     | Ask the optional AI assistant about spending, periods and products. Answers come with reports calculated from your organization's records.                                |
| **🏡 Share a workspace**        | Use separate organizations for a household or team. Switch between them with one account, assign roles and manage access from the web.                                    |

## Built for the moment you get the receipt

<table>
  <tr>
    <td align="center" width="33%"><strong>1. Capture</strong><br /><sub>QR, gallery or a vertical scan</sub></td>
    <td align="center" width="33%"><strong>2. Review</strong><br /><sub>Check the items, categories and total</sub></td>
    <td align="center" width="33%"><strong>3. Understand</strong><br /><sub>See the month in one place</sub></td>
  </tr>
  <tr>
    <td><a href="docs/assets/showcase/en/android-capture.png"><img src="docs/assets/showcase/en/android-capture.png" alt="Native Android receipt capture with QR, camera and gallery options, dark theme" width="100%" /></a></td>
    <td><a href="docs/assets/showcase/en/android-receipt.png"><img src="docs/assets/showcase/en/android-receipt.png" alt="Native Android review of a fictional receipt with merchant, total and product categories" width="100%" /></a></td>
    <td><a href="docs/assets/showcase/en/android-overview.png"><img src="docs/assets/showcase/en/android-overview.png" alt="Native Android monthly overview with fictional income, expenses and categories, light theme" width="100%" /></a></td>
  </tr>
</table>

**You stay in control.** Correct the merchant, address, date, quantities, prices or categories before confirming. Recognition can leave uncertain fields for review; a missing total is never silently replaced with a guess.

The phone opens receipt websites through **its own network**, then sends the page text and screenshots to your Finora server for processing. One server-side AI key can serve your devices. Long-receipt stitching happens locally on the phone. [Capture guide and limitations →](docs/LONG-RECEIPTS.md)

## A workspace that feels like yours

Mint, warm gold and a little more breathing room. On the web, choose Classic (signature green), White, or Material Black (neutral charcoal surfaces with mint accents). The toolbar cycles all three instantly; profile settings also offer the system appearance. Android retains its system, light and dark options. Preferences are saved independently on each device.

<table>
  <tr>
    <td align="center" width="50%"><strong>Light, clear and calm</strong></td>
    <td align="center" width="50%"><strong>Dark, focused and comfortable</strong></td>
  </tr>
  <tr>
    <td><a href="docs/assets/showcase/en/web-light.jpg"><img src="docs/assets/showcase/en/web-light.jpg" alt="Finora web dashboard in light theme with fictional demonstration data" width="100%" /></a></td>
    <td><a href="docs/assets/showcase/en/web-dark.jpg"><img src="docs/assets/showcase/en/web-dark.jpg" alt="The same Finora web dashboard in dark theme with fictional demonstration data" width="100%" /></a></td>
  </tr>
</table>

<p align="center"><a href="docs/SHOWCASE.md#en"><strong>Explore purchases, reports, the assistant and mobile finances →</strong></a><br /><sub>Actual application screens. All people, organizations and financial records shown are fictional.</sub></p>

## Enter a receipt manually

Organization administrators can create a receipt without a photo, QR code, AI service or imported bank transaction. On the web, open **Receipts → Add receipt → Manual**. On Android 1.12+, open the central **Add** tab → **Manual receipt**.

Enter the store, date, payment account and items. Enter each item at its actual line price, including any item-specific reductions. For a receipt-wide discount, enter a percentage or an amount in the receipt currency. A 10% discount on a 250 MDL receipt saves 25 MDL and records one expense of 225 MDL. Category totals and purchase history reflect each item’s share of the discount. You can attach an original later. A failed connection can be retried without duplicating the expense. Regular members keep their existing upload and review permissions.

## Your language, from the first sign-in

**English and Russian are available in both the web and native Android apps.** Choose a language on the sign-in screen, or change it later under **My profile → Interface language** on the web and **avatar → Language** on Android.

The default **Device language** option uses Russian when the device's primary language is Russian, and English otherwise. An explicit choice is remembered on that browser or phone, including after signing out. Names, receipt contents and other information you enter stay exactly as you entered them.

<table>
<tr><th width="50%">Choose before signing in</th><th width="50%">Change it in your profile</th></tr>
<tr>
<td><a href="docs/assets/showcase/en/web-login.jpg"><img src="docs/assets/showcase/en/web-login.jpg" alt="Finora English sign-in screen with the language selector" width="100%" /></a></td>
<td><a href="docs/assets/showcase/en/web-settings.jpg"><img src="docs/assets/showcase/en/web-settings.jpg" alt="Finora English profile settings with language and appearance choices" width="100%" /></a></td>
</tr>
</table>

[English screen gallery](docs/SHOWCASE.md#en) · [Русские экраны](docs/SHOWCASE.md#ru) · [Language guide](docs/LANGUAGES.md#en)

## Ask your records, get the numbers

> “Compare groceries in August and September.”<br />
> “Find my LAPTE purchases.”<br />
> “Where did I pay less for the same product?”

Finora's assistant searches and explains **your own records**. The backend validates the request and calculates reports; the AI adds an explanation. Follow-up questions keep context, and purchase results link back to their receipts.

**Finora AI** stays available in the lower-right corner of the web interface, knows the current page and can open a section on request. Android offers explicit navigation buttons; reading shared or old messages never changes screens. Record changes require reviewing the exact proposal and approving it; Android asks for a separate confirmation. Expand the web conversation for a full-height workspace. Ask about balances, debts, income plans, transactions and budgets, or compare receipt spending by user across the full recorded history. **Budgets** offers both cards and a compact category list, sorted by spending from largest to smallest.

- **Useful without AI:** preset summaries, category reports and price comparisons work without a provider.
- **Choose your provider:** OpenAI with an encrypted server-side key, or optional Ollama on your own hardware.
- **Explicit approval for changes:** the chat can prepare record changes with exact amounts and targets. Only the requester can confirm them; financial actions use the existing validated APIs and audit history.
- **Clear data boundaries:** only the selected organization's data is used. Recognition content and context needed for an answer are sent to the configured provider when AI is enabled.

Price comparisons use historical purchases, not live shop offers. [How the assistant works →](docs/ASSISTANT.md)

## Get started

### Run locally with Docker

Install **Docker with Compose, Git and Python 3.11+**, then:

```bash
git clone https://github.com/gadmin2151/Finora.git
cd Finora
python3 scripts/init.py
python3 scripts/deploy.py
```

Open **[localhost:8088](http://localhost:8088)**. Sign in as `admin` using the random initial password in `.secrets/admin_password`, then change it in **Settings → Security**. There is no shared default password or public registration.

### Put it on your server

The installer supports **Debian 12 / 13** and Docker images for **amd64 / arm64**:

```bash
sudo apt-get update
sudo apt-get install -y git
sudo git clone https://github.com/gadmin2151/Finora.git /opt/finora
cd /opt/finora
sudo ./scripts/install-debian.sh --domain finance.example.com
```

Replace the domain with your own. Caddy needs DNS pointing to the server and ports **80/443** for automatic HTTPS. Prefer a tunnel? Use the [Cloudflare Tunnel guide](README.ru.md#cloudflare-tunnel).

### Connect Android

[**Download the signed APK and view installation instructions →**](android/README.md)

Enter your server's **HTTPS URL**, username and password, then choose an organization. The native app supports receipt capture and review, history, monthly overview, income, debts and the assistant. Administration screens are available in the web interface.

[Installation, updates and recovery](docs/DEPLOYMENT.md) · [Full Russian manual](README.ru.md) · [Configuration reference](.env.example)

## Server administrator settings

Deployed on 10 October 2026 at [System settings](https://finora.gadmin.work/#system-settings), source `b3ee1e9`, schema `d81ac57e09f2`. API/worker are healthy; the existing configuration and encrypted backup were verified. Android remains 1.20.0/code34. [Deployment evidence](docs/SYSTEM-SETTINGS-DEPLOYMENT.json).

Server administrators can open **Management → System settings** on the web, even before selecting an organization. The page provides a typed allowlist for Firebase/push, AI timeouts and CPU threads, receipt extraction and upload limits. Credentials are write-only encrypted overrides with explicit keep, replace, inherit and disable actions. Organization settings remain separate; database, encryption keys, security and mounted ADC infrastructure are not editable. Saved revisions and push provider boundary observations are shown separately. See [system settings](docs/SYSTEM-SETTINGS.md) for precedence, runtime behavior and rollback.

## Your server, with clear boundaries

| Area           | Current support                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clients**    | Responsive web interface and native Android 8+. No native iOS app yet.                                                                                                    |
| **Language**   | English and Russian web/Android interfaces; device-language default and a saved manual choice. Receipt recognition is independent of the interface language.                                                                                                              |
| **Money**      | MDL reports; MDL, EUR, USD and RON accounts, with the exchange rate saved on each transaction.                                                                            |
| **Receipts**   | Photos, electronic receipt pages including Moldova's MEV/SFS, multiple photos and bank payment confirmations. Provider availability and image quality affect recognition. |
| **Categories** | 34 everyday presets, including groceries, sweets, coffee, energy drinks, tobacco and household supplies. Custom rules and reclassification of existing receipts.          |
| **Access**     | Organization-scoped data, administrator/member roles, password resets, session revocation and recoverable organization/user deletion.                                     |
| **Data**       | PostgreSQL plus private receipt files on your server. Encrypted backups and a recovery procedure. Records are not end-to-end encrypted.                                   |
| **Banking**    | Manual entry and receipt import. Automatic bank-account synchronization is not included.                                                                                  |

Finora is actively developed. Review recognized data before posting and keep backups of the database, receipt files and server secrets. [Security policy](SECURITY.md) · [Backup and restore](README.ru.md#резервное-копирование-и-восстановление)

## Built to be understood and extended

**FastAPI · PostgreSQL 17 · React / TypeScript · Kotlin / Jetpack Compose · Docker Compose**

```mermaid
flowchart LR
    Web[Web app] -->|HTTPS| API[Finora API]
    Android[Android app] -->|HTTPS| API
    Android -->|Phone network| Receipt[Receipt websites]
    API --> Database[(PostgreSQL)]
    API --> Originals[Private receipt originals]
    Worker[Background worker] --> Database
    Worker --> Originals
    Worker --> AI[Optional OpenAI / Ollama]
```

Server CI checks tests, migrations, formatting, dependencies and both container architectures before publishing images. Android CI checks formatting, unit tests, release lint and the release build. See the workflows above for the latest results.

| Explore                        | Guide                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Install, update or restore     | [Deployment](docs/DEPLOYMENT.md) · [Русская инструкция](README.ru.md)                                                |
| Set up your phone              | [Android](android/README.md) · [Long receipts](docs/LONG-RECEIPTS.md)                                                |
| Manage shared finances         | [Organizations and users](docs/MANAGEMENT.md) · [Mobile income and debts](docs/MOBILE-FINANCE.md)                    |
| Choose your interface language | [English and Russian](docs/LANGUAGES.md#en) · [Bilingual screenshots](docs/SHOWCASE.md) |
| Understand the calculations    | [AI and reports](docs/ASSISTANT.md)                                                                                  |
| Contribute or report a problem | [Developer guide](CONTRIBUTING.md) · [Issues](https://github.com/gadmin2151/Finora/issues) · [Security](SECURITY.md) |

Have an idea that makes everyday finance simpler? Open an issue with the use case. Contributions to receipt handling, accessibility, translations and documentation are welcome; use synthetic examples instead of personal financial data.

The public service's bilingual [privacy policy](https://finora.gadmin.work/privacy.html) is also linked from Android sign-in and profile screens. Self-hosted operators control their own server data and backups.

---

<p align="center"><strong>Your receipts. Your money. Your server.</strong><br />Built by <a href="https://github.com/gadmin2151">gadmin2151</a> · 27G Finora · <a href="LICENSE">MIT license</a></p>
