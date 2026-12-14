<x-filament-panels::page>
    <div class="bc-rext-docs">
        <style>
            .bc-rext-docs pre{background:var(--bc-soft);border:1px solid var(--bc-line);border-radius:12px;padding:14px 16px;overflow-x:auto;font-size:12.5px;line-height:1.55;margin:0}
            .bc-rext-docs code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
            .bc-rext-docs h3{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--bc-muted);margin:0 0 10px}
            .bc-rext-docs ol.bc-flow{counter-reset:step;list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:10px}
            .bc-rext-docs ol.bc-flow li{counter-increment:step;display:flex;gap:12px;align-items:baseline;font-size:13.5px;line-height:1.5}
            .bc-rext-docs ol.bc-flow li::before{content:counter(step);flex-shrink:0;width:22px;height:22px;border-radius:999px;background:var(--bc-ink);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
            .bc-rext-docs .bc-example-grid{display:grid;grid-template-columns:1fr;gap:16px}
            .bc-rext-docs .bc-example-grid>div{min-width:0}
            @media (min-width:900px){.bc-rext-docs .bc-example-grid{grid-template-columns:1fr 1fr}}
        </style>

        <section class="bc-admin-hero">
            <div>
                <span class="bc-admin-eyebrow">FR-REXT · MACHINE-TIER EXPORT</span>
                <h2>Room export, from token to transcript.</h2>
                <p>
                    An integrator holds one <code>rex_</code> token per room and pages that room's
                    messages over plain HTTPS — no session, no login, no workspace header. This page
                    is a concise summary; every exact field, cursor rule, error and rate limit is in
                    the downloadable guide below, kept code-verified so an AI agent (or you) can
                    implement against it directly.
                </p>
            </div>
        </section>

        <x-filament::section heading="Who reads exports">
            <div class="bc-admin-grid-three">
                <div class="bc-admin-card">
                    <h3>Scheduled summarizer</h3>
                    <p>Poll the room every 30 s with <code>?after_seq=&lt;last&gt;</code> and feed new
                    messages to your model. The token is read-only end to end — a leak exposes one
                    room, and revoking it takes effect on the next request.</p>
                </div>
                <div class="bc-admin-card">
                    <h3>Digest &amp; reporting</h3>
                    <p>Backfill history with <code>?before_seq=</code> pages (newest-first windows,
                    ascending output), then keep the catch-up loop warm for a daily digest job.</p>
                </div>
                <div class="bc-admin-card">
                    <h3>Archive &amp; compliance</h3>
                    <p>Every successful sweep writes one append-only <code>room_export.messages_read</code>
                    audit row (count, seq window, cursors, UA, IP) — the trail is the usage source of truth.</p>
                </div>
            </div>
        </x-filament::section>

        <x-filament::section heading="Before you start">
            <ol class="bc-flow">
                <li>Issue a token in <a href="/admin/room-export-tokens">Room Export Tokens</a> (or via API-249 with a member token). You must be a room admin+, workspace admin+/owner, or system admin — a plain room member cannot mint a credential for the room they chat in.</li>
                <li>The plaintext <code>rex_…</code> is shown <strong>exactly once</strong> — in the issuance notification or the 201 response. No endpoint ever returns it again.</li>
                <li>Put it straight into your secret manager. Lost it? The only recovery is revoke + reissue — that is by design, not a bug.</li>
            </ol>
        </x-filament::section>

        <x-filament::section heading="Your first sweep">
            <ol class="bc-flow">
                <li><strong>Read</strong> — <code>GET /api/v1/export/rooms/{room}/messages</code> (API-247) with <code>Authorization: Bearer rex_…</code>. No cursors = the latest page, ascending.</li>
                <li><strong>Note the room</strong> — the response carries <code>room.last_seq</code>; start your cursor there for "new only", or at <code>0</code> for everything.</li>
                <li><strong>Poll</strong> — <code>?after_seq=&lt;last processed seq&gt;</code> returns everything strictly newer, ascending. Advance to the last returned seq; if <code>has_more_after</code>, drain immediately.</li>
                <li><strong>Backfill</strong> — page backwards with <code>?before_seq=</code> while <code>has_more_before</code> is true.</li>
                <li><strong>Handle 401</strong> — revoked and unknown share one code (no oracle); expired has its own with <code>details.expires_at</code>. Reissue and update your secret store.</li>
            </ol>
        </x-filament::section>

        <x-filament::section heading="Read your first page — API-247">
            <div class="bc-example-grid">
                <div>
                    <h3>Request</h3>
                    <pre><code>GET /api/v1/export/rooms/01JD7K4T9QWZ3MNR8VXCE5HBA2/messages?after_seq=3&amp;limit=100 HTTP/1.1
Host: {{ $this->baseHost() }}
Authorization: Bearer rex_c1f8…

# no X-Workspace-Id, no session — the token's room IS its scope;
# the server establishes the workspace from the token row itself</code></pre>
                </div>
                <div>
                    <h3>200 response</h3>
                    <pre><code>{
  "data": {
    "room": {
      "id": "01JD7K4T9QWZ3MNR8VXCE5HBA2",
      "name": "Engineering",
      "type": "group",
      "last_seq": 5
    },
    "messages": [
      {
        "seq": 4,
        "type": "text",
        "sender": { "username": "somchai", "display_name": "Somchai J." },
        "body": "Deploy window is 14:00 UTC.",
        "deleted_at": null,
        "mentions": [],
        "attachments": []
      }
    ],
    "has_more_before": true,
    "has_more_after": false
  }
}</code></pre>
                </div>
            </div>
            <p style="margin-top:14px;font-size:13px;color:var(--bc-muted)">
                Trimmed for the page — the full message object (sender identity, tombstones,
                <code>reply_to</code> snippets, attachment metadata with temporary signed URLs,
                and the deliberate absence of <code>reactions</code>/<code>my_reaction</code>) is in
                the guide §7. Cursor rules and the polling loop: §6.
            </p>
        </x-filament::section>

        <x-filament::section heading="Cursors &amp; polling">
            <div class="bc-admin-table-wrap">
                <table class="bc-admin-table">
                    <thead><tr><th>Mode</th><th>Query</th><th>Returns</th></tr></thead>
                    <tbody>
                        <tr><td>Latest page</td><td><em>(none)</em></td><td>the newest <code>limit</code> messages, ascending</td></tr>
                        <tr><td>Catch-up</td><td><code>?after_seq=N</code></td><td>everything <code>seq &gt; N</code>, ascending — the main loop</td></tr>
                        <tr><td>Backwards</td><td><code>?before_seq=N</code></td><td>the newest <code>limit</code> with <code>seq &lt; N</code>, ascending</td></tr>
                    </tbody>
                </table>
            </div>
            <p style="margin-top:10px;font-size:13px;color:var(--bc-muted)">
                <code>after_seq</code> wins when both are sent · <code>limit</code> 1–100, default 50 ·
                output is <em>always</em> ascending · <code>seq</code> is per-room, monotonic and
                contiguous (deleted rows keep their tombstone slot) · a truncated page sets
                <code>has_more_after</code> — drain it immediately, don't wait for the next tick.
            </p>
        </x-filament::section>

        <x-filament::section heading="Common errors">
            <div class="bc-admin-table-wrap">
                <table class="bc-admin-table">
                    <thead><tr><th>Code</th><th>HTTP</th><th>Meaning</th><th>Action</th></tr></thead>
                    <tbody>
                        @foreach($this->commonErrors() as $e)
                            <tr>
                                <td><code>{{ $e['code'] }}</code></td>
                                <td>{{ $e['http'] }}</td>
                                <td>{{ $e['meaning'] }}</td>
                                <td>{{ $e['action'] }}</td>
                            </tr>
                        @endforeach
                    </tbody>
                </table>
            </div>
            <p style="margin-top:10px;font-size:13px;color:var(--bc-muted)">
                Full table incl. <code>NOT_FOUND</code> / <code>VALIDATION_FAILED</code>, the error
                envelope, rate limits and a troubleshooting flowchart in the guide §8–§12.
            </p>
        </x-filament::section>

        <x-filament::section heading="Full reference & tools">
            <p style="font-size:13.5px;line-height:1.6">
                This page is a summary. The two downloads above (<strong>full guide</strong> and
                <strong>OpenAPI</strong>) are the complete, code-verified source — read them directly if
                you are an AI agent implementing this integration, or if you need the full endpoint,
                error and rate-limit reference. The guide's package also ships a runnable Bruno
                collection (no signer needed — plain bearer headers) covering both the machine-tier
                read and the member-tier token management.
            </p>
            <p style="margin-top:8px;font-size:13.5px;line-height:1.6">
                Sibling integration: <strong>Public Chat</strong> (partner HMAC rooms) has its own
                guide — see the <em>Public Chat guide</em> page in this same menu.
            </p>
            @php($meta = $this->guideMeta())
            @if($meta['exists'])
                <p style="margin-top:8px;font-size:12px;color:var(--bc-muted)">Guide last updated {{ $meta['updated_at'] }}.</p>
            @endif
        </x-filament::section>
    </div>
</x-filament-panels::page>
