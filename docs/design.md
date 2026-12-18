# Apogee controls

Use Svelte 5, semantic HTML, component CSS and [shared tokens](../src/ui/kit/tokens.css) in both frontends. Run `npm run dev` and open `/design.html` for the [interactive examples](../src/ui/preview/Gallery.svelte). They use fixture data and never write saves, send game commands or connect to Convex.

The references below are WebGL captures of the current build with the reference vehicle. They show the density and visual hierarchy the game has now. After a layout change, run `npm run build` and `node tests/harness/reference-images.ts` to recapture them. The vehicle is an example of a player choice. New pilots still start with an empty vehicle.

## Flight HUD

[![Ascent at 28 km with throttle, navball, stage summary and ascent readings around an open horizon](design/flight.png)](design/flight.png)

Use the flight capture as the baseline for how little UI stays visible. The spacecraft and its surroundings should draw the eye first. Use the gallery to test individual controls and the [full game view](../src/ui/flight/Flight.svelte) to judge layout.

- Overlay Svelte instruments on the full flight surface. Keep the center and horizon clear. Leave gaps between controls open to camera input, including inside transparent wrappers.
- **Leave the upper-right corner below the menu icons clear for friend notifications.** A request such as “Kit wants to pilot the lander” can appear there briefly. Keep that space empty and available for camera input when idle. Incoming requests should never move instruments, cover warnings or take keyboard focus from the pilot.
- Ask what the pilot needs to see or do **right now**. Keep frequent readings and immediate actions small, legible and in predictable places near the edges. Group related readings around an instrument before adding another panel.
- Show a warning or maneuver cue when it becomes relevant. Clear it when the condition passes. Put setup, editing and detailed breakdowns one tap away. Keep essential actions available by touch and keyboard.
- Use small icons and restrained color for routine actions. Keep the touch area at least 44 × 44 CSS pixels even when the visible control is smaller. At larger UI scales, collapse secondary detail first. Scaling the HUD should never resize the scene or change camera zoom.

Review the same flight with the HUD hidden and visible on a phone and desktop, at default and enlarged scale. Can you still see the craft and trajectory, drag the camera through open space and tell what the next stage will do without opening an editor?

## Flight staging

[![Expanded stage list during ascent with the stage parachute, core engines and the next booster separation above the Stage button](design/staging.png)](design/staging.png)

Keep the sequence vertical. Mark the next stage in the staging color. Show firing engines separately, each with a local fuel gauge and a distinct firing indicator. An empty local tank can still have a running engine while a pump delivers fuel.

Open a stage to see its actions. Expand a group such as three parachutes to move individual copies. Highlight the corresponding hardware on the craft. Keep active hardware locked and inspectable. A pending decoupler can still move while its booster is firing.

Drag a number to reorder a stage. Drop a part on a stage to join it, or between stages to create one. Preview the destination before release. Support cancellation, undo before firing and an equivalent Move control. Editing must never fire a stage.

The capture shows the stage list as it is in the game. Where this section describes behavior the capture does not show, follow the text. Check touch targets, long sequences, valid moves and changing flight state in the game. Preserve the existing staging safeguards, keyboard shortcut and touch action.

## Vehicle Assembly Building

[![Assembly bay with the boosters category open beside the full reference vehicle, its summary and assembly list](design/vab.png)](design/vab.png)

- Give the vehicle the clearest space. Keep the parts picker to one side and put infrequent details behind selection. On a narrow screen, let the picker retract during placement.
- While placing a part, highlight the attachment point and preview every symmetry copy on the craft. The player should be able to tell what will attach before releasing the part.
- Reuse the stage numbers and symbols from flight. Keep essential build figures together and leave the full breakdown available on demand.
- Make the trip to the pad and back to editing short. **To launchpad** leaves the vehicle on the pad. Space fires the next stage. Preserve the design for the next attempt.

## Part popovers

[![Meridian tank popover in the assembly bay with a propellant slider, masses and a remove action](design/part-popovers.png)](design/part-popovers.png)

Anchor the popover to the selected part with a short line. Keep the part visible as the camera moves. Highlight every copy affected by an edit. The chain and count in the header let the pilot switch between one part and its symmetry group.

Use short labels, aligned values and compact rows. The reference shows a 212 CSS pixel wide menu with roughly 17 pixel rows at desktop scale, captured at twice that resolution. Keep the larger touch targets described above. Explain individual controls on hover, keyboard focus or long press.

Keep related readings together. Use the tank example for spacing and fuel breakdown. Show the direction and rate of installed pumps rather than crossfeed, priority or reserve controls.

When larger text or a long list would force scrolling, group related rows under an icon strip. A camera, for example, could group capture, pointing and data settings. Let pilots switch layouts without changing their settings.

## Choose a control

- Use [ActionButton](../src/ui/components/ActionButton.svelte) with `variant="primary"` for the main action in a panel and `secondary` for other actions. Reserve the filled `stage` variant for an explicit staging action in expanded controls. Supply a visible label or an accessible name for icon buttons. Leave navigation as a link.
- Use [Choice](../src/ui/kit/Choice.svelte) for a short, exclusive choice such as Career or Sandbox. Give the group a label. Use a native select when choices are numerous. Use a pressed button for an independent toggle.
- Use [Range](../src/ui/kit/Range.svelte) for a bounded value. Provide its label, limits, step and unit. Preserve the control and its focus when telemetry changes.
- Keep the native [dialog](../src/app/markup.ts) and its focus and Escape behavior. Test shortcuts with a text field focused.
- Keep gameplay commands and press-and-hold behavior in the existing [controllers](../src/app/controls.ts). Keep part placement and stage dragging in their existing controllers. Provide an alternative such as [Move](../src/ui/staging/MoveAction.svelte) for anyone who cannot drag.
- For a searchable picker or another complex focus pattern, evaluate [Bits UI](https://bits-ui.com/docs/introduction) behind a small Svelte component. Check keyboard, touch, focus restoration, bundle impact and offline operation. The current kit needs no third-party control library.

## Scale a panel

Apply `.ap-surface` at the panel boundary. Set `--ap-scale` once as a multiplier. Leave the scale control and its reset outside that boundary. The gallery slider is a prototype. Existing cockpit panels keep their current layout until migrated.

```svelte
<section class="ap-surface" style:--ap-scale={percent / 100}>
  <Range label="Throttle" bind:value={throttle} />
</section>
```

Size type, gaps, icons and padding in `em`. Use `var(--ap-gap)` and `var(--ap-radius)`. Let controls wrap. Use container queries in `em` so larger text triggers the same layout as a narrower panel. Keep touch targets at least `var(--ap-target)` on both axes. Keep canvas dimensions, camera zoom and pointer coordinates independent of UI scale.

Use Inter Tight for controls and Space Mono for changing numbers. Keep units beside their values. The **pilot color** is the primary color of the pilot’s interface theme, exposed as `--ap-accent`. Use it for primary actions, focus and selection, with `--ap-selected` for tinted backgrounds. Never name a fixed hue when you mean the pilot color, because each pilot picks their own theme.

The **staging color** is a fixed orange, `--ap-action`. Reserve it for the Stage button and the next-stage marker. Staging fires hardware and can’t be undone, so it looks the same for every pilot, theme and save. Don’t use it for anything else, and don’t substitute the pilot color. Mint marks nominal status. Warnings, engine glow and safety lights keep their own fixed colors. Pair color with text or an icon. Keep the scene visible behind the controls and leave gaps available for camera input.

The **system color** is the solar system’s primary color. It belongs to the world, not the interface. Use it for painted scenery and the default rocket trim. Once a pilot picks a different trim, the vehicle and its part previews follow that choice. Changing the pilot color leaves the scene alone, and the system color never tints controls.

## Verify changes

Run `npm run test:svelte`. The [gallery tests](../tests/design.svelte.spec.ts) cover 288, 358 and 728 pixel panels at 80%, 100%, 130% and 160%. Check long names, disabled and locked controls, keyboard focus and touch reach. For game changes also build and run the relevant browser suites. The gallery is an isolated example, so it cannot catch a collision between two real cockpit panels.
