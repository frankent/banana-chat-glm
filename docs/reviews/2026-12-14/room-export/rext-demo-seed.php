<?php

// Throwaway demo seed for the FR-REXT live E2E test (docs/reviews/2026-12-14).
// Idempotent-ish: reuses rows by slug/username on re-run.

use App\Enums\RoomRole;
use App\Enums\UserStatus;
use App\Enums\WorkspaceStatus;
use App\Models\Message;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Models\Workspace;

// ---- people --------------------------------------------------------------
$owner = User::query()->firstOrCreate(
    ['username' => 'tony'],
    User::factory()->definition() + ['display_name' => 'Tony Stark'],
);
$member = User::query()->firstOrCreate(
    ['username' => 'somchai'],
    User::factory()->definition() + ['display_name' => 'Somchai Jaidee'],
);
$admin = User::query()->firstOrCreate(
    ['username' => 'root'],
    User::factory()->systemAdmin()->definition() + ['display_name' => 'Root Admin'],
);

// ---- workspace + rooms ---------------------------------------------------
$ws = Workspace::query()->firstOrCreate(['slug' => 'acme'], ['name' => 'Acme Corporation', 'status' => WorkspaceStatus::Active]);
foreach ([[$owner->id, 'owner'], [$member->id, 'member'], [$admin->id, 'admin']] as [$uid, $role]) {
    if (! $ws->members()->wherePivot('user_id', $uid)->exists()) {
        $ws->members()->attach($uid, ['role' => $role]);
    }
}

$room = Room::query()->where('workspace_id', $ws->id)->where('name', 'Engineering')->first();
if ($room === null) {
    $room = Room::query()->create([
        'workspace_id' => $ws->id,
        'type' => 'group',
        'name' => 'Engineering',
        'created_by' => $owner->id,
        'owner_id' => $owner->id,
        'member_count' => 2,
        'last_message_at' => now(),
    ]);
}
foreach ([$owner, $member] as $i => $user) {
    if (! RoomMember::query()->where('room_id', $room->id)->where('user_id', $user->id)->exists()) {
        RoomMember::query()->create([
            'room_id' => $room->id,
            'user_id' => $user->id,
            'workspace_id' => $ws->id,
            'role' => $i === 0 ? RoomRole::Owner : RoomRole::Member,
            'added_by' => $owner->id,
        ]);
    }
}

// ---- messages ------------------------------------------------------------
if (Message::query()->where('room_id', $room->id)->count() === 0) {
    $lines = [
        ['somchai', 'Morning all — deploy window for the export API is 14:00 UTC.'],
        ['tony', 'Acknowledged. I have seeded the demo room and issued a token for the summarizer.'],
        ['somchai', 'Cursor semantics follow API-041 minus around_seq, right?'],
        ['tony', 'Correct. after_seq is the catch-up loop the summarizer polls.'],
        ['somchai', 'Nice. Stakeholder digest should be ready by Friday.'],
    ];
    $byName = ['tony' => $owner, 'somchai' => $member];
    foreach ($lines as $i => [$who, $body]) {
        Message::query()->create([
            'room_id' => $room->id,
            'workspace_id' => $ws->id,
            'sender_id' => $byName[$who]->id,
            'seq' => $i + 1,
            'type' => 'text',
            'body' => $body,
            'client_message_id' => (string) Illuminate\Support\Str::uuid(),
        ]);
    }
    $room->forceFill(['last_seq' => count($lines), 'last_message_at' => now()])->save();
}

fwrite(STDERR, sprintf(
    "SEED OK\nws=%s room=%s owner=%s member=%s admin=%s messages=%d\n",
    $ws->id, $room->id, $owner->id, $member->id, $admin->id,
    Message::query()->where('room_id', $room->id)->count(),
));
