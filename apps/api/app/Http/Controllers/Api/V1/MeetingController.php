<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Calls\CallCapacity;
use App\Domain\Calls\MeetingService;
use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Models\Meeting;
use App\Models\User;
use App\Support\WorkspaceContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class MeetingController extends Controller
{
    public function __construct(private MeetingService $meetings, private WorkspaceContext $context, private CallCapacity $capacity) {}

    private function enabled(): void
    {
        abort_unless(config('calls.enabled') && config('calls.secret') && config('calls.url'), 503);
    }

    private function identity(Request $r): ?User
    {
        if (! $r->bearerToken()) {
            return null;
        }
        $user = Auth::guard('api')->user();
        abort_unless($user, 401);
        abort_unless($user->status === UserStatus::Active && ! $user->must_change_password, 403);

        return $user;
    }

    private function find(string $code): Meeting
    {
        $this->enabled();
        $m = Meeting::where('code', $code)->firstOrFail();
        abort_unless($this->meetings->available($m), 410);

        return $m;
    }

    public function index(Request $r)
    {
        $this->enabled();

        return response()->json(['data' => Meeting::where('workspace_id', $this->context->id())->where('created_by', $r->user()->id)->whereNotIn('id', DB::table('public_chat_rooms')->whereNotNull('meeting_id')->select('meeting_id'))->latest()->limit(100)->get()->map(fn ($m) => $this->meetings->summary($m))]);
    }

    public function create(Request $r)
    {
        $this->enabled();
        $d = $r->validate(['title' => ['required', 'string', 'max:120'], 'expires_in_hours' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:168']]);
        // FR-CALL-006 / DEC-057: the link snapshots the live capacity at creation.
        // FR-MEET-001 / DEC-112: explicit null = never expires; absent key keeps the 168h default.
        $hours = array_key_exists('expires_in_hours', $d) ? $d['expires_in_hours'] : 168;
        $m = Meeting::create(['workspace_id' => $this->context->id(), 'created_by' => $r->user()->id, 'title' => $d['title'], 'code' => bin2hex(random_bytes(32)), 'expires_at' => $hours === null ? null : now()->addHours($hours), 'capacity' => $this->capacity->group()]);

        return response()->json(['data' => $this->meetings->summary($m)], 201);
    }

    public function end(Request $r, string $id)
    {
        $m = Meeting::where('workspace_id', $this->context->id())->where('created_by', $r->user()->id)->findOrFail($id);
        $this->meetings->end($m);

        return response()->noContent();
    }

    // FR-MEET-001 / DEC-112: owner-editable expiry. DB-only, so like end()
    // there is no calls.enabled guard. Null = permanent; hours = new expiry.
    public function expiry(Request $r, string $id)
    {
        $m = Meeting::where('workspace_id', $this->context->id())->where('created_by', $r->user()->id)->findOrFail($id);
        abort_unless(! $m->ended_at, 409);
        $d = $r->validate(['expires_in_hours' => ['present', 'nullable', 'integer', 'min:1', 'max:168']]);
        $m->update(['expires_at' => $d['expires_in_hours'] === null ? null : now()->addHours($d['expires_in_hours'])]);

        return response()->json(['data' => $this->meetings->summary($m)]);
    }

    public function show(Request $r, string $code)
    {
        $u = $this->identity($r);
        $m = $this->find($code);

        return response()->json(['data' => ['title' => $m->title, 'expires_at' => $m->expires_at, 'capacity' => $m->capacity, 'identity' => $u ? ['name' => $u->display_name, 'member' => true] : null]])->header('Cache-Control', 'no-store');
    }

    public function join(Request $r, string $code)
    {
        $u = $this->identity($r);
        $m = $this->find($code);
        $d = $r->validate(['name' => ['nullable', 'string', 'max:80'], 'participant_token' => ['nullable', 'string', 'size:64']]);

        return response()->json(['data' => $this->meetings->join($m, $u, $u ? $r->attributes->get('chat_session')->id : null, isset($d['name']) ? trim($d['name']) : null, $d['participant_token'] ?? null)])->header('Cache-Control', 'no-store');
    }

    public function leave(Request $r, string $code)
    {
        $m = Meeting::where('code', $code)->firstOrFail();
        $d = $r->validate(['participant_token' => ['required', 'string', 'max:128']]);
        $this->meetings->leave($m, $d['participant_token']);

        return response()->noContent();
    }
}
