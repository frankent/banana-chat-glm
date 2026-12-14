<?php

namespace App\Http\Middleware;

use App\Exceptions\ApiException;
use App\Models\RoomExportToken;
use App\Support\WorkspaceContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * FR-REXT-004 / DEC-107 — bearer authentication for the machine export tier
 * (`/api/v1/export/*`). Alias: `export.token`.
 *
 * NOT A GUARD, deliberately — the same contract as VerifyPublicChatSignature
 * (FR-PCHAT-031): Auth::viaRequest must return an Authenticatable and there is
 * no User here; a summarizer server is not a person. So this middleware never
 * throws AuthenticationException (bootstrap/app.php would render it as
 * AUTH_TOKEN_INVALID, actively misleading for a client whose ONLY credential
 * is a room token). Every failure is an ApiException carrying a REXT_* code
 * from §7.1.
 *
 * ---- HEADERS ---------------------------------------------------------------
 *   Authorization: Bearer rex_...   the token IS the credential. 'rex_' + 64
 *   lowercase hex, shape-checked before any DB touch.
 *
 * ---- VERIFICATION ORDER — fail-closed, cheapest first -----------------------
 *   1. bearer present + token shape           -> 401 REXT_TOKEN_INVALID
 *   2. sha256 lookup (no scopes; the token is
 *      what establishes the workspace)         -> 401 REXT_TOKEN_INVALID
 *   3. not revoked                             -> 401 REXT_TOKEN_INVALID
 *   4. not past expires_at                     -> 401 REXT_TOKEN_EXPIRED
 *   5. token's workspace exists                -> 401 REXT_TOKEN_INVALID
 *   6. WorkspaceContext::set + throttled
 *      last_used_at
 *   7. ONLY THEN the controller binds the room
 *      (path room vs token room) and reads.
 *
 * Steps 2+3 share ONE code deliberately: an unauthenticated prober must not
 * learn whether a guessed token id exists or was merely revoked. Step 4 is
 * separate because the holder always knows their own expiry — that is
 * information for them, not a leak (rextTokenExpired's docblock).
 *
 * AN ARCHIVED WORKSPACE STILL READS. The HMAC tier demands status Active
 * because partners WRITE there; this tier is read-only end to end, matching
 * WorkspaceContextMiddleware's own "archived = read-only" semantics. A
 * frozen workspace whose transcript a stakeholder report still sweeps is the
 * intended case, not a loophole.
 *
 * The room binding is NOT here: the middleware knows the token, the controller
 * knows the path. Splitting keeps one definition of the mismatch (403
 * REXT_ROOM_MISMATCH) inside the only place that resolves both sides.
 */
class VerifyRoomExportToken
{
    /** Where the verified token is handed to the controller. */
    public const REQUEST_ATTRIBUTE = 'room_export_token';

    public function __construct(
        private readonly WorkspaceContext $context,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        // ---- 1. bearer present and well-formed ----------------------------
        $bearer = (string) $request->bearerToken();

        // \A..\z, never ^..$ — '$' also matches before a trailing newline, the
        // same header-smuggle anchor lesson as FR-PCHAT-031.
        if (preg_match('/\A'.preg_quote(RoomExportToken::TOKEN_PREFIX, '/').'[0-9a-f]{64}\z/', $bearer) !== 1) {
            throw ApiException::rextTokenInvalid();
        }

        // ---- 2/3. lookup, revoked ------------------------------------------
        // findByHash is withoutGlobalScopes() by contract (see the model): no
        // workspace context exists yet — this lookup IS what establishes it.
        $token = RoomExportToken::findByHash(RoomExportToken::hashToken($bearer));

        if ($token === null || $token->isRevoked()) {
            throw ApiException::rextTokenInvalid();
        }

        // ---- 4. expiry ------------------------------------------------------
        if ($token->isExpired()) {
            throw ApiException::rextTokenExpired($token->expires_at?->toIso8601String());
        }

        // ---- 5. the token's workspace still exists --------------------------
        // nullOnDelete cascade removes the row only with the workspace, but a
        // defensive read keeps a half-deleted state at 401 instead of a 500
        // inside the controller. Archived is allowed (read-only tier).
        $workspace = $token->workspace()->withoutGlobalScopes()->first();

        if ($workspace === null) {
            throw ApiException::rextTokenInvalid();
        }

        // ---- 6. context + provenance ----------------------------------------
        // WorkspaceContext::set accepts a null membership — a summarizer server
        // is not a member of anything. WorkspaceScope becomes effective for
        // everything the controller reads AFTERWARDS; the room resolution that
        // follows is workspace-scoped through it, which is what makes a
        // cross-workspace room id a plain 404 (no oracle).
        $this->context->set($workspace, null);

        $token->touchLastUsedThrottled();

        $request->attributes->set(self::REQUEST_ATTRIBUTE, $token);

        // ---- 7. room binding + the read are the CONTROLLER's job ------------
        return $next($request);
    }
}
