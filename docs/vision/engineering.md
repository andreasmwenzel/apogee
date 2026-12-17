# Engineering is gameplay

A rocket becomes unstable as its tanks empty. The pilot checks where the center of mass moved, changes which tanks drain first and flies again. The same parts, assembled the same way, can behave differently because the player understood what went wrong.

That's the kind of realism we want. Players should be able to reason about a spacecraft using what they know about gravity, momentum, heat and structural loads. The instruments should help them test those ideas.

Before adding a new physical effect, ask what a player could observe, what decision it would change and how they could try a different solution. Choosing which tanks feed an engine passes that test. Making players run a pipe to every tank adds work to every build for little extra choice.

## Repeat the experiment

Keep the simulation deterministic and save useful test flights so we can repeat them as the game grows. For the tank example, fly the same design twice and change only the drain order. Compare the center of mass and how the rocket responds to steering as it burns fuel.

See the [architecture guide](../../ARCHITECTURE.md) and [flight test harnesses](../../CONTRIBUTING.md#test-harnesses).

[Back to the Apogee vision](../../VISION.md)
