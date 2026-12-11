# TON-Coin

An early-stage, non-custodial TON dApp foundation. The connected wallet is used
only when the user explicitly requests and approves a transaction. The app does
not hold private keys or provide background signing.

**Not production-ready:** the Jetton contracts are an unaudited Acton starter.
The experimental STON.fi integration is disabled by default and has not been
validated against a live DEX. Staking, mining, automated agent execution, and
on-chain verification are not implemented. Do not send funds to an unknown
contract or interpret this repository as an audited financial product.

## Run the app

Requires Node.js 22+ and npm. The TON Connect manifest must identify the actual
public HTTPS URL of the deployed app. For local development the default is
`http://localhost:5173`.

```sh
npm ci
npm run dev
# Production build: use the full public app URL, without a trailing slash.
VITE_APP_URL=https://your-domain.example npm run build
npm test
```

GitHub Pages builds and deploys this app from the `main` branch to
`https://rfof-network.github.io/TON-Coin/`.

The [TGRAM Mini App](https://rfof-network.github.io/TGRAM/app/index.html)
embeds TON-Coin under **Launchpad → TON-Coin dApp**. This is navigation and
embedding only: wallet, GitHub and AI chat sessions are not shared. The
assistant can read public GitHub repository/file context when requested, but
cannot modify repositories.

## Global profile API (InterBOxSpiderWeb)

`api/profile.py` is a Python/Vercel serverless API for the **Global profile and
Settings** panel. It stores one JSON file per Telegram user in a configured
private GitHub repository (`profiles/<telegram-user-id>.json`). The API accepts
only fresh, HMAC-verified Telegram Mini App `initData`; profile reads and writes
go directly to GitHub's Contents API from the server. Browser storage is not
used as a fallback, and the UI reports success only after the remote operation
completes. Saving uses the current file SHA, so simultaneous updates conflict
instead of silently overwriting one another. Profile JSON is encrypted on the
server with AES-256-GCM before it reaches GitHub; the encryption key is never
sent to the browser or stored in the repository.

The embedded TON-Coin page can obtain Telegram Mini App initData from its
same-origin TGRAM parent; the Python API independently verifies the signature.
This does not extend to TGRAM's separate browser-login session or establish
shared wallet or GitHub authorization.

To deploy the API, create a Vercel project from this repository and configure
these **server-side** environment variables there. Also set `VITE_APP_URL` to
that Vercel deployment's public HTTPS URL so the existing TON Connect manifest
build can complete:

- `TELEGRAM_BOT_TOKEN`: the bot token used to validate Telegram Mini App data.
- `PROFILE_GITHUB_TOKEN`: a fine-grained GitHub token with Contents read/write
  access only to the private profile repository.
- `PROFILE_GITHUB_REPO`: repository in `owner/name` form.
- `PROFILE_GITHUB_BRANCH`: target branch (defaults to `main`).
- `PROFILE_ENCRYPTION_KEY_B64`: base64 encoding of a randomly generated
  32-byte AES key; store it only as a Vercel server-side secret.
- `PROFILE_ALLOWED_ORIGINS`: comma-separated allowed web origins; include
  `https://rfof-network.github.io`.

Generate the encryption key on a trusted machine with
`python -c 'import os,base64; print(base64.b64encode(os.urandom(32)).decode())'`.
Keep a protected recovery backup; losing the key makes existing profile JSON
unreadable.

Then set the GitHub repository Actions variable `PROFILE_API_URL` to the
deployed HTTPS URL ending in `/api/profile`; the Pages build injects it as
`VITE_PROFILE_API_URL`. Secrets must never be placed in frontend variables,
committed files, profile JSON, or chat messages. The profile endpoint rejects
fields whose names indicate passwords, tokens, private keys, or recovery
phrases and limits the JSON payload to 16 KB. It is not a general database or
an OAuth provider.

**GitHub Connect** uses TGRAM's existing `/api/settings` GitHub device flow.
Open TON-Coin inside the TGRAM Mini App in Telegram, start the login, open
GitHub's device page and enter the displayed code, then confirm in TON-Coin.
TGRAM verifies the Telegram identity and stores the GitHub token server-side.
After confirmation, the app can list and select up to the 50 repositories
returned by TGRAM; the selection is in-memory for that view only, not a change
to the global profile repository. Disconnect clears TGRAM's stored connection;
revoke the app's GitHub authorization separately in GitHub settings if desired.
The flow depends on TGRAM's deployment and configured GitHub device client ID.
In an ordinary browser without Telegram initData it cannot authenticate.
The TON-Coin AI chat can also show the connected account with `/github` and
list accessible repositories with `/repos` without loading the local model.
It does not execute GitHub writes. TGRAM's separate private Telegram bot has
`/code` for AI-generated pull requests and a manual merge button; that path is
not invoked by TON-Coin's web chat. GitHub commits and merges are not TON
mainnet transactions.

The optional `GITHUB_APP_SLUG` Actions variable also exposes a separate GitHub
App installation link; installation does not itself log in or connect the
profile API. The global profile API uses its own operator-configured repository
and token, not the user's TGRAM GitHub connection.

The endpoint source is deployable but requires those operator-managed secrets
and a Vercel deployment before global profile sync can be used. Until then, the
profile panel remains unavailable rather than persisting data only locally.

### Optional encrypted profile mirrors

The profile API can additionally write the **same encrypted profile envelope**
to 2–9 private GitHub repositories. This is GitHub repository replication
through one API, not independent cloud providers, a shared TGRAM database, an
on-chain record, or a highly available multi-master system. No login sessions,
GitHub tokens or wallet secrets are replicated. All repositories are peers for
consistency checks: no repository is chosen as the authoritative winner.

To enable it, prepare private repositories with the same existing branch and
give the server-side `PROFILE_GITHUB_TOKEN` Contents read/write access to each.
Set the server-side variable `PROFILE_MIRROR_REPOSITORIES` to a JSON array,
for example `["owner/private-profile-a","owner/private-profile-b","owner/private-profile-c"]`.
The shared `PROFILE_GITHUB_BRANCH`, path template and encryption key apply to
all of them. The API checks that each repository is private before access.
When the variable is absent, the original single-repository mode remains in
effect. Do not configure public repositories or put secrets in frontend
variables.

Before enabling mirrors on existing data, pause **all** profile writers and
copy each existing encrypted profile file byte-for-byte to the same path and
branch in every mirror. Check the copies match before switching configuration.
All writers must use this API; direct GitHub edits and old API deployments can
cause conflicts. Mirror reads require every repository to be reachable and
contain identical bytes, or all to lack the profile. Saves require the
`revision` returned by a preceding read; the PHP client accepts it as the third
argument to `save`. A successful save means the API wrote and reread the same
encrypted envelope from all targets. GitHub's Contents API uses the old file
SHA to detect conflicting file updates, but does **not** make writes across
repositories atomic ([GitHub documentation](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)).

An outage, timeout or concurrent write can therefore leave a partial update.
The API reports `profile_mirror_write_incomplete` or `profile_mirror_conflict`
and refuses mismatched reads and further saves; it never silently chooses a
winner. On such an error, pause writers, back up every affected encrypted
file and its Git history, inspect and explicitly resolve the versions, then
copy the chosen encrypted file byte-for-byte to all targets using each target's
current SHA. Resume only after all copies match. Protect the encryption key
and backups throughout. A network timeout can occur after a write was accepted,
so even an unconfirmed response requires inspection before retrying.

Nine targets involve many serial GitHub requests. Configure the hosting
function's maximum duration to at least 180 seconds and use a hosting plan
that permits it; intermediary timeouts can still interrupt a write. See
[Vercel's function duration documentation](https://vercel.com/docs/functions/configuring-functions/duration).
This design deliberately sacrifices availability when any target fails, and
GitHub, the single API deployment and the shared key remain common points of
failure. Repository copies do not by themselves establish six or nine
independently operated clouds.

The local assistant also provides `/security`, `/security aes` and
`/security nmap`. These are defensive guidance, not device scans: the app does
not invoke Nmap or claim to detect malware, MITM interception, backdoors or
Pegasus-class spyware. The Nmap example is restricted to loopback
(`127.0.0.1`) and must be run manually on the device you own. A compromised
device can capture data before encryption or after decryption.

`integrations/php/ProfileApiClient.php` calls the same JSON API from PHP. It
requires HTTPS with certificate checks enabled and forwards the user's Telegram
`initData`; it contains no bot token or GitHub credential. Frontend, Python and
PHP therefore share one request/response contract without exposing server
secrets.

## Intended ecosystem architecture

```text
InterBOxSpiderWeb / Cell AI Spider-Cloud
  rfof-network.github.ton — intended root and control layer
                         |
TGRAM — intended bridge layer for applications and services
                         |
TON-Coin — blockchain-cloud product layer: wallet UI and TON contracts
```

These are intended roles, not proof of a deployed shared cloud or enforced
security boundaries. The projects retain their existing implementations and
operate independently. In particular, this repository does not implement a
shared identity service, cross-app session transfer, a storage bridge, or
owner authentication. A connected wallet address alone does not grant admin
rights. The TON contracts are unaudited.

The **TON Cell calculator** encodes text locally with TON snake serialization
and displays UTF-8 bytes, payload bits, cell count and BOC size. An optional
user-supplied nanoTON-per-cell rate produces an illustrative total only. It
does not calculate actual network fees, charge a user, store data on-chain or
implement the TGRAM credit system. Never enter private keys or recovery phrases.
The calculator also reproduces the separate TGRAM MTS message-fee model:
32-bit prefix, UTF-8 payload, modeled 127-byte cells, historical basechain
parameter-25 rates from 28 November 2026 and illustrative wallet gas. These
are not live config values and do not verify a contract, charge anyone, or
estimate the complete transaction or storage fees. See
[TGRAM's documented formula](https://github.com/RFOF-NETWORK/TGRAM/blob/main/docs/GESAMTPLAN.md#gebührenformel-ton-config-parameter-25-basechain).
This reproduces TGRAM's MTS UI model, not its separate
[`api/_cells.js`](https://github.com/RFOF-NETWORK/TGRAM/blob/8e366d47196363bff9a682d4076329258a237443/api/_cells.js),
which uses different fixed rates and measures a different payload. The two
estimates are not interchangeable. Tests compare the modeled bits and cell
counts with an actual serialized TON comment body, not with a deployed contract.
An optional NEC storage-price reference follows the
[NEC byte-value example](https://github.com/RFOF-NETWORK/NEC/blob/bcc121f2665bec2b7eb93b9e870abc00c4b89a88/README.md):
bytes per euro = 10¹² / euros per TB. The price and its time period are
chosen by the user; the calculator uses exact fractions in euro cents, not a
live price. It estimates proportional storage cost, not income, recycling proof,
NEC minting, TON conversion or an actual payment. The NEC example uses a
placeholder data provider, not a working price feed.
The local AI chat connects to the same calculator: each draft and chat message
has an optional local payload and MTS preview. These measurements are not model
token counts, are not sent to TGRAM in local mode, and do not write messages to TON Cells.
The chat can also be explicitly switched to TGRAM Copilot mode. In that mode
the current prompt or supported slash command is sent over HTTPS to TGRAM's
existing `/api/copilot` endpoint; the local model is not used. TGRAM validates
Telegram Mini App `initData` for personal commands. If TON-Coin cannot access
that signed data, personal and admin commands remain unavailable. `/help` shows
the endpoint's known command set. Public `/repo` and `/file` context and
browser-local `/cmd` custom prompts are also available. TGRAM's account-bound
commands are still subject to its Telegram identity verification. AI replies through this endpoint may use TGRAM credits. The endpoint
can return the subject account's latest on-chain transaction links, but does
not prove that a particular chat reply caused or was paid by that transaction.
Links are restricted to HTTPS Telegram or TON explorer hosts. Explicitly
confirm `/loeschen ja` before deleting TGRAM user data. The Telegram bot's
separate bot-wallet transaction path is not invoked by this web API.
TGRAM's separate Telegram bot has code for a bot-wallet-funded self-transfer
on eligible AI replies, subject to configuration, balance, rate limits and
transaction confirmation. Its Guardian endpoint is a read-only health check.
Neither exposes a verified interface here to pay for or bind TON-Coin's local
AI messages to a transaction. The bot link opens a separate Telegram conversation;
it does not transfer chat content or establish a payment.

## Burn, mint and value backing

The connected TON Jetton starter supports admin minting and standard
wallet-initiated burns, but defines no Cell-to-token exchange ratio. The
[NEC application](https://github.com/RFOF-NETWORK/PRAI-MTK-NEC/blob/91a00046186d142ac39471ab26ad499df6ae623d/app/src/main/java/com/example/ui/screens/EcosystemMatrixSection.kt)
describes each mint as a deduction against real fiduciary backing; this is a
stated policy, not proof of collateral or a deployed TON-Coin oracle/contract.
The [AI-chain example](https://github.com/RFOF-NETWORK/ai-chain/blob/3d86482e405eb66222345e6f0bf6a4d373b364d/ai_token.py)
burns an explicitly supplied AI amount and shows a sample reward of
`0.01 AI` per compute unit, but it does not define a matching burn-per-unit
rate. The NEC 4:2 allocation and CTC 90:10 distribution are different rules,
not burn-to-mint ratios. TON-Coin does not combine these into a conversion,
mint tokens from byte counts, claim collateral, or run autonomous supply
changes. A production issuance rule needs a specified token, measured input,
verified backing source, limits, and an audited on-chain implementation.

## Testnet Jetton launchpad

The launchpad prepares metadata and calculates supply locally. With a connected
testnet wallet and a user-supplied, browser-accessible self-hosted **testnet TON
JSON-RPC v2** endpoint it can prepare an unaudited starter-minter deployment.
Metadata is encoded on-chain, with the connected wallet as admin and zero initial
supply. The UI displays the derived address and requests wallet approval; a
separate action checks the reported contract code and admin and requests a
second approval to mint the planned amount to the specified recipient. Each
user controls their own wallet and minter. The admin can mint again, change
metadata, and upgrade code; this is not a fixed-supply contract.

Jettons are contract-based tokens that run on TON, distinct from its native
currency, Gram/Toncoin. Their on-chain transactions consume native currency in
network fees. Building useful applications, voluntarily providing liquidity
for an actual Jetton/TON market, and staking are possible ways to participate in
the ecosystem, but liquidity provision and staking carry risks and do not
guarantee returns, demand, or price appreciation. This launchpad does not
automatically provide liquidity, stake, or spend funds on a user's behalf.

The endpoint must support CORS and HTTPS, or HTTP on localhost. A localhost
endpoint refers to the browser's own device, including when using a phone.
It is the operator's responsibility to configure a testnet endpoint; responses
are trusted and are not independently verified. Deploy attaches 0.05 TON and
mint attaches 0.095 TON; additional wallet/network fees apply. Amounts are not
a fee estimate and transactions may fail. Wallet submission or an active
contract alone does not prove a specific mint succeeded: inspect the full
testnet trace and recipient balance. These flows are emulated but have not been
validated end-to-end against a live testnet wallet and node. There is no mainnet
launch, pool creation, or token registration.

For an independently operated RPC, [TON HTTP API](https://github.com/toncenter/ton-http-api)
can use a self-operated lite server. Follow its deployment instructions, pin
the version and use a **testnet** lite-server configuration rather than its
default mainnet configuration. Configure CORS and network access appropriately;
do not expose an unauthenticated service publicly. The indexer API v3 and TON
JSON-RPC v2 are different APIs and are not interchangeable.

Metadata JSON remains downloadable. A versioned TON-Coin draft can also be
copied and pasted manually for local exchange. The import also accepts metadata
JSON exported by TGRAM TLPFG and its `total_supply`; TGRAM-specific game URL
and mini-app fields are not imported. TGRAM cannot automatically import the
TON-Coin draft format. This is not synchronization: TGRAM's current iframe does
not expose a verified exchange protocol and may block file downloads due to its sandbox.
Never put private keys or recovery phrases in a draft.

The TON and GRAM sections show unavailable market data; TON/GRAM and GRAM/TON
show the 1:1 relationship between names, not market prices or trading pools.
TON and Gram refer to the same native currency. No market-data adapter is implemented yet. A real chart
requires a verified Jetton master, pair, pool and DEX plus a synchronized,
self-hosted TON node and indexer. A generic indexed swap action's account list
does not by itself prove which pool produced its amounts, particularly for
multi-hop routes; do not treat it as a verified pool-specific price. The
standalone `src/candles.ts` aggregation module accepts already verified
single-pool finalized trades and calculates exact rational OHLC prices and
integer volumes, omitting empty intervals. It does not retrieve or verify
trades and is not connected to the UI.

The interface presents the project-specific dimensions
`123|4|5|6(1[0])|6(2[7])|6(3[8])|6(4[9{10}])` without assigning unprovided
meanings to their components. It describes the project's association of Gram
with Pavel Durov and its TON-Coin identity with Satoramy, not a verified claim
of ownership of the native currency or of authority over the network. The
[TON documentation](https://docs.ton.org/foundations/whitepapers/overview)
states that Toncoin was renamed Gram after a vote; a future name change is not
guaranteed by this project.

Open the configured URL, connect a wallet, and select the wallet's network in
the transfer form. A wallet confirmation is required for every transfer. The
wallet's returned message is not proof of on-chain completion; inspect the
transaction in a block explorer. TON Connect handles connection restoration and
mobile wallet handoff. Wallet availability depends on the wallet and device;
WalletConnect is a separate protocol and is not implemented here.

Use **Disconnect wallet** to end this app's wallet connection. Disconnecting
does not cancel transactions already approved or submitted. The displayed
developer address is public and informational; the app does not authenticate
an owner or restrict access to an owner wallet. Never share recovery phrases
or private keys.

## AI chat and commands

In local mode, select **Load local model** to download the third-party
Qwen2.5-0.5B model and its runtime from WebLLM's external hosts. This can require
a large download, significant device memory, and a WebGPU-compatible browser
and GPU; some mobile devices will not work. The model runs locally after
loading and prompts are not sent to an AI service. The model is not trained or
owned by TON-Coin.

The chat can be switched to **Use TGRAM Copilot and bot commands**. In that
mode, prompts and supported TGRAM commands are sent over HTTPS to TGRAM's
existing `/api/copilot` endpoint; requests may consume TGRAM credits. TGRAM
validates Telegram Mini App `initData` for personal commands. If TON-Coin cannot
access that signed data, personal and admin commands remain unavailable. This
does not share sessions, login credentials, or wallet authorization with TGRAM.
The endpoint's available command set is shown by `/help`. `/repo` and `/file`
read public GitHub context; `/cmd` stores custom prompt commands in this
browser's local storage. Neither command changes a repository.

`/send TON <address> <amount>` only prefills the TON transfer form. Review the
details and submit manually; TonConnect still requires explicit wallet
approval. An optional transfer comment is included in the wallet request and
shown in the local cell preview. Chat commands do not initiate transactions.
`/balance` displays the connected address but does not query live balances;
`/mining`, transaction history and chat-based swaps are not implemented.

Chat history is held in page memory only and is lost on reload or closing the
page; model files may be cached by the browser. Users can opt in to share their
connected public wallet address with the local model; changing this choice
clears the chat and changing or disconnecting the wallet resets the AI session.
The assistant cannot control wallets or access blockchain data, TON Cells or developer sessions, and does not
authenticate an owner, provide shared accounts, or implement a credit system.
Its answers may be incorrect. Never enter private keys or recovery phrases.

An experimental, mainnet-only TON-to-Jetton swap interface can be explicitly
enabled at build time with `VITE_ENABLE_EXPERIMENTAL_SWAPS=true`. It uses
STON.fi's public API and router SDK and Toncenter RPC, not a local AMM.
It requires those services to be reachable from the browser, trusts their
responses, and has not been tested end-to-end against the live network.
Before enabling it for real funds, independently verify quotes, router
addresses, transactions, refunds, and token authenticity. Quotes expire after
30 seconds; each swap requires wallet approval. A submitted message is not
proof that all asynchronous swap transactions succeeded.

Mobile wallets must be able to fetch the manifest and icon themselves.
`localhost` on a phone does not point to your development machine; use a
public HTTPS app URL for mobile testing and set `VITE_APP_URL` accordingly,
including the app's path if it is hosted in a subdirectory.

The developer address `UQDk-1Gqc4YIC22LTAAZLxomhkyp-V52B0yaeHgmk3t9Lli6`
is displayed for reference only. It does not prove ownership, authorize a
connected wallet, or configure an agentic wallet.

## Agentic wallets

TON Connect does not grant unattended signing. Agentic wallets use a separate
operator key and require explicit owner onboarding, funding, and on-chain
authorization. The official MCP server can be used separately:

```sh
npx skills add ton-connect/kit/packages/mcp
NETWORK=testnet npx @ton/mcp@0.1.15-alpha.23
```

See the [official MCP documentation](https://github.com/ton-connect/kit/tree/main/packages/mcp)
and [Agentic Wallets](https://agents.ton.org/). Select and validate the intended
wallet and network explicitly, emulate before broadcasting, and check the full
transaction trace afterward. `examples/ton-mcp.json` is a testnet stdio MCP
configuration for clients using the `mcpServers` JSON format; review the
client's documentation before adding it. It is not loaded automatically and
does not bind the agent to the developer address. Use the MCP
`agentic_validate_wallet` tool with the intended agent wallet, network, and
owner address, and complete owner authorization before granting an operator
key. Displaying an address is not proof of control. MCP registry secrets are stored in a locally
obfuscated file, not encrypted with an external secret; secure the host and never commit keys or mnemonics. The skills installer downloads external
code; review its source and pin an appropriate version before use.

## Acton workspace

The Jetton contracts, native Tolk tests, wrappers, and management scripts were
generated from the Acton 1.2.1 `jetton` template. The minter starts with zero
supply; its admin can mint, change metadata, and upgrade the contract. These
are powerful privileges, not a fixed-supply policy. No deployment is included
or verified on-chain. The supplied developer address is not automatically
assigned as admin: specify an address you control and verify it before any
deployment.

Install the verified v1.2.1 release for your platform from
the [official release](https://github.com/ton-blockchain/acton/releases/tag/v1.2.1),
check its published SHA-256 checksum, and run `acton init --stdlib-only` after
checkout. Then:

```sh
acton build
acton fmt --check
acton check
acton test --fuzz-seed 42 --coverage --coverage-format lcov
acton test tests/gas.test.tolk --baseline-snapshot benchmarks/jetton-gas.json --fail-on-diff
acton wrapper --all --ts
acton test --ui
```

Generated TypeScript wrappers are in `wrappers-ts/`; regenerate them after
changing contracts. `acton test --ui` provides decoded traces where an ABI is
available. Use `acton test --debug` and the official TON IDE extension for
debugging; Acton's language server is `acton ls`. See `acton test --help` for
fuzz seeds, mutation testing, fork options, and gas snapshots. The native fuzz
test checks transfer balance conservation over 64 inputs. CI compares the
focused gas suite with the checked-in Acton 1.2.1 baseline; deliberate gas
changes require reviewing and regenerating that baseline with
`acton test tests/gas.test.tolk --snapshot benchmarks/jetton-gas.json`. No live
fork scenarios are configured. The Contracts workflow also offers a manually
triggered critical mutation run with a 70% minimum. The most recent local run
killed 16 of 21 compilable mutants; five survived and two did not compile.
Mutation includes imported sources, so survivors must be reviewed in context;
this is not evidence that the contracts are secure.

VS Code and Cursor can use the recommended TON extension and the provided
tasks for the test UI and full backtraces. For JetBrains, install the TON
plugin and open this directory as an Acton project. Zed users can run `acton
ls` through a compatible Tolk language-server extension; no Zed debugger is
configured. Features vary by editor and extension version.

The scripts create on-chain metadata by default and support deployment and
administration. For off-chain TEP-64 metadata, publish a JSON document such as
`metadata/ton-coin.json` at a public HTTPS URL and set `JETTON_METADATA_URI`
to that URL before deployment or a metadata update. Hosting and integrity of
that document are the operator's responsibility.
For local emulation run `acton run deploy-emulation`. To experiment on testnet,
create and fund a testnet wallet (`acton wallet new --name deployer --local
--airdrop`) and run `acton run deploy-testnet`. Set metadata and
`JETTON_ADMIN_ADDRESS` explicitly as needed; see `scripts/utils/common.tolk`.
Never put wallet keys or `.env` files in source control. Mainnet deployment is
not configured as an automated job; obtain an independent audit and specify
token policy before considering it.

On TON, contracts execute when messages arrive; block history alone cannot
trigger autonomous reward distribution. Staking needs a funded reward model
and a defined trigger or permissionless keeper. Before implementing financial
contracts, specify token supply, admin rights, fees, staking rewards, mining
rules, oracle/routing assumptions, and failure recovery, then obtain independent
security review.

Beispiel Angriffs Abwehr:„
The repository is `RFOF-NETWORK/TON-Coin`; the requested owner
`RFDF-NETWORK` is not the current repository owner.“

## Ökosystem-Grundsatz: verbinden statt ersetzen

Dieses Repo ist Teil des RFOF-NETWORK-Ökosystems (Zentrum:
[rfof-mining-blockchain](https://github.com/RFOF-NETWORK/rfof-mining-blockchain)).
Alles, was hier bereits existiert, bleibt: neue Fähigkeiten werden
**parallel zum Bestehenden** angeschlossen — Serverless ∥ Serverfull,
TonConnect ∥ eigene Logins, Box ∥ direkte Node. Nichts wird ersetzt
oder abgeschaltet; fällt ein Bein aus, tragen die anderen weiter. So entsteht
stetig mehr, und das Netz wird mit jedem Anschluss stabiler.

Rolle in dieser Ordnung: das **TON-dApp-Fundament** (TonConnect, Swap,
Launchpad, Global Profile API) — Entwickler-Grad 5: Kettendaten live über
TonConnect + ton_proof; der RFOF-Connect-Stecker ist als nächster Anschluss
vorbereitet. TON Connect und der Telegram-Login sind korrekt und TABU.

## Ökosystem-Matrix (identisch in allen READMEs)

Diese Matrix steht **wortgleich in allen Repos** — egal von wo aus man
sie liest, das Bild ist dasselbe: sieben Knoten, ein Netz, eine Ordnung
(**verbinden statt ersetzen**). Bestehendes bleibt, Neues wird parallel
angeschlossen; so entsteht stetig mehr und das Netz wird stabiler.

| # | Repo | Rolle im Netz | Connect-Punkt | Session | Grad |
|---|------|---------------|---------------|---------|------|
| 1 | [rfof-mining-blockchain](https://github.com/RFOF-NETWORK/rfof-mining-blockchain) | Zentrum: PoWS-Kette (Go), Wallet-UI, SDK/ABI, Unified rApp Center | Quelle des RFOF-Connect-Steckers + rApp-Registry (`web/apps/rapp-registry.json`) | `rfof.connect.v1` (Quelle) + on-chain `X-RFOF-Session` | 5 |
| 2 | [TGRAM](https://github.com/RFOF-NETWORK/TGRAM) | Telegram Mini App: Trading, Launchpad, Mining, Stars, KI-Gateway | Kabel-Box (16 Steckdosen, `api/_rfof.js`) | `rfof.connect.v1` via Box + Supabase + Telegram initData | 5 |
| 3 | [TON-Coin](https://github.com/RFOF-NETWORK/TON-Coin) | TON-dApp-Fundament: TonConnect, Swap, Launchpad, Global Profile API | TonConnect + ton_proof (TABU — korrekt) + Stecker-Anschluss vorbereitet | Telegram initData + GitHub Device-Flow | 5 |
| 4 | [rfof-network.github.ton](https://github.com/RFOF-NETWORK/rfof-network.github.ton) | PRAI-Hub: Auth, BIP39, KI-Chat, RBAC, Contracts | Stecker gekoppelt (`_rfofPlug`/`_rfofUnplug` in auth.js) | Hub-Session (15 min, CSRF, Lockout) + `rfof.connect.v1` | 4 |
| 5 | [PRAI-MTK-NEC](https://github.com/RFOF-NETWORK/PRAI-MTK-NEC) | AI-Studio-App + rApp-Center (Banking-rApp) + Alchemy-Demo | rApp in der Unified-Registry + Stecker-Anschluss | offen | 1 |
| 6 | [RFOF-NETWORK-CORE](https://github.com/RFOF-NETWORK/RFOF-NETWORK-CORE) | Android-Basis-App + frontend + contracts | Stecker anschließbar | Skeleton | 1 |
| 7 | [MajoranaQubitBytes-](https://github.com/RFOF-NETWORK/MajoranaQubitBytes-) | Quantum-Android-Skeleton | Stecker anschließbar | Skeleton | 1 |
| 8 | [RFOF-NETWORK.github.io](https://github.com/RFOF-NETWORK/RFOF-NETWORK.github.io) | **Ebene über allem**: reine Domain-Oberseite, keine Entwicklung | — | statisch | TABU |

Grad-Legende: **1** statisch + CI/Pages + Hygiene · **2** + Auth (eigen oder
fremd, CSRF/Lockout) · **3** + Settings/Profil mit Maske · **4** +
vereinheitlichte Session (`rfof.connect.v1`) · **5** + Kettendaten live
(Node/ABI-Sockets, Cells, Transfers). Grad 1 → 4 schafft der eine
RFOF-Connect-Stecker, ohne Design oder Theming anzutasten — jede Website
behält ihr Gesicht, alle sprechen dieselbe Session-Sprache.

Zeile 8 ist **TABU**: `RFOF-NETWORK.github.io` ist die Ebene über allem —
dieses Repo wird niemals von uns bzw. der KI angefasst oder
weiterentwickelt; es bleibt dauerhaft unberührt.
