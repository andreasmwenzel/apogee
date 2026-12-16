# Apogee controls

Use Svelte 5, semantic HTML, component CSS and [shared tokens](../src/ui/kit/tokens.css) in both frontends. Run `npm run dev` and open `/design.html` for the [interactive examples](../src/ui/preview/Gallery.svelte). They use fixture data and never write saves, send game commands or connect to Convex.

## Choose a control

- Use [ActionButton](../src/ui/components/ActionButton.svelte) with `variant="primary"` for the main action, `secondary` for other actions and `stage` for firing a stage. Supply a visible label or an accessible name for icon buttons. Leave navigation as a link.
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

Use Inter Tight for controls and Space Mono for changing numbers. Keep units beside their values. Cyan marks selection, orange identifies staging, and mint marks nominal status. Pair color with text or an icon. Keep the scene visible behind the controls and leave gaps available for camera input.

## Verify changes

Run `npm run test:svelte`. The [gallery tests](../tests/design.svelte.spec.ts) cover 288, 358 and 728 pixel panels at 80%, 100%, 130% and 160%. Check long names, disabled and locked controls, keyboard focus and touch reach. For game changes also build and run the relevant browser suites. The gallery is an isolated example, so it cannot catch a collision between two real cockpit panels.
