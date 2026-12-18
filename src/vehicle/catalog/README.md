# Part definitions

Start with the family file for the part you want to change. The [catalogue](../catalog.ts) exports all families in the order used by Assembly. [Types](types.ts) defines the common fields and the capabilities of each family.

- Add a named row with a unique ID, display name and Career tier. IDs stay independent of the display text. Array positions select parts in designs. Append rows so the current starter configuration and fixtures keep selecting the intended parts.
- Use kilograms for dry mass and propellant, metres for lengths, square metres for areas, newtons for force, seconds for specific impulse and newton-metres for torque. Each booster row describes one motor with its own fuel. Fin specifications describe a pair. The assembly compiler scales them to the installed count.
- Put the specifications in the definition and mutable state on the installed hardware. For example, a tank defines capacity and the flight records remaining fuel. Use the existing motor, fuel storage and equipment fields when applicable.
- Give engines and tanks a shared `family` for browsing related parts in the VAB. A family suggests a pairing. Attachment rules and dimensions still determine fit.
- Choose an engine or tank `model` from the [visual families](../../render/families.ts). The parts drawer, WebGL and Canvas share this choice. Set bell count, exit radius and tank length separately on the part.
- Use the vehicle's [paint and fixed materials](../../../art/README.md#paint-and-fixed-materials) for new parts. Check the part thumbnail, WebGL model and Canvas view with a rocket painted a different color than the pad.
- [Connections](connections.ts) are installed between tanks with the Pumps tool. Their reach is in metres and rate in kg/s. They have no separate drag surface, heat state or impact test.
- Add a family to the catalogue explicitly. Check attachment rules, rendering, stage compilation, Career availability and inspection in the VAB and in flight. Verify the change with a small craft in Node and an isolated browser profile.
