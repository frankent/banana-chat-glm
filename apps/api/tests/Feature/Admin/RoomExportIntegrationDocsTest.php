<?php

use App\Filament\Pages\RoomExportIntegration;
use App\Models\User;
use Illuminate\Support\Facades\File;
use Livewire\Livewire;

/** FR-ADM-017 — concise, downloadable Room Export integration guide under /admin. */
test('TC-ADM-091 the page renders for a system admin and shows the resolved base host', function () {
    $this->actingAs(User::factory()->systemAdmin()->create(), 'admin');

    Livewire::test(RoomExportIntegration::class)
        ->assertSuccessful()
        ->assertSee(parse_url((string) config('app.url'), PHP_URL_HOST));
});

test('TC-ADM-092 downloading the full guide streams the real markdown file', function () {
    $this->actingAs(User::factory()->systemAdmin()->create(), 'admin');

    Livewire::test(RoomExportIntegration::class)
        ->callAction('downloadGuide')
        ->assertFileDownloaded('room-export-integration-guide.md');

    expect(File::exists(base_path('resources/docs/room-export/README.md')))->toBeTrue();
});

test('TC-ADM-093 downloading the OpenAPI spec streams the real file', function () {
    $this->actingAs(User::factory()->systemAdmin()->create(), 'admin');

    Livewire::test(RoomExportIntegration::class)
        ->callAction('downloadOpenApi')
        ->assertFileDownloaded('room-export-openapi.yaml');

    expect(File::exists(base_path('openapi.yaml')))->toBeTrue();
});

test('TC-ADM-094 the common-errors table matches the shipped REXT error codes', function () {
    $this->actingAs(User::factory()->systemAdmin()->create(), 'admin');

    $page = new RoomExportIntegration;
    $codes = array_column($page->commonErrors(), 'code');

    // These are the exact codes ApiException exposes for the export feature —
    // a renamed/removed code here should fail this test, not just look wrong
    // on the page.
    foreach (['REXT_TOKEN_INVALID', 'REXT_TOKEN_EXPIRED', 'REXT_ROOM_MISMATCH', 'ROOM_EXPIRED', 'ROOM_FORBIDDEN', 'RATE_LIMITED'] as $expected) {
        expect($codes)->toContain($expected);
    }
});
