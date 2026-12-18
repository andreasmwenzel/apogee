# Family and diameter study

[Generate the review](../README.md#family-and-diameter-study) to inspect all six vehicles. Use the lineup to judge scale and the hardware views to judge detail. Hardware and engine views frame each subject individually. The game uses the six nominal diameters below. The original study remains a scale reference.

## Nominal stack diameters

Measure the circular contact face in metres. Fins, panel spans, fairing envelopes, flanges and bell exits can differ from that diameter. The examples use names from the catalogue to identify a part's role. The compact tank and engine ship as Glint. Wisp keeps its Career fuel and thrust in a longer tank with a smaller bell.

| Joint  | Example         | Hardware above the engine                                                   | Design cues                                                              |
| ------ | --------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 0.75 m | Lumen Wisp      | Wisp tank, separator, guidance bus                                          | Eight gold blanket panels and two exposed solar wings for orbital work   |
| 1.5 m  | Breeze Kite     | T-9, transition, separator, telemetry, nose cone                            | Compact banded case, copper bell and swept fins                          |
| 2 m    | Stratus Swift   | T-36, separator, one-seat return capsule, parachute                         | Stock white barrel with vertical lettering and graphite skirts           |
| 3 m    | Zenith Meridian | Meridian tank, separator, two-seat return capsule, parachute                | Panelled service module, radiator slots, solar wings and dark cabin      |
| 4.5 m  | Thunder Titan   | T-96, transition, separator, 3 m payload fairing                            | Exposed insulation, bright ribbed ends and a single large bell           |
| 6 m    | Thunder Tempest | T-120, transition, separator, 4.5 m payload fairing, paired 2 m side motors | Five bells, reinforced thrust frame and two attachment shoes per booster |

Lumen and Zenith are shown in space configuration with their arrays extended. A launch integration pass will need stowed panels and fairing clearance. The two smaller classes carry instruments. The 2 m and 3 m examples introduce crewed return. Thunder can carry a smaller return vehicle through a transition.

## Mating faces

Each axial component has its origin at its lower plane. Local +Z points toward the nose. The diameter on the lower face may differ from the upper one. A missing port means a closed end. Read the port type and `diameter_m` on the Blender empty. The large circle is a guide for the contact face. `interfaces.json` records the axial order and assembled offsets. The generator checks 28 pairs of ports for coincident centres, opposite normals, equal diameters and matching types before rendering.

- **Axial.** Match equal diameters across families. Five reversible adapters connect adjacent sizes. Their axial lengths are 0.690, 0.460, 0.920, 1.380 and 1.380 m in ascending diameter order. Chain them for larger differences. Count the length of every piece and leave room for separation hardware.
- **Recovery.** The two capsule tops each carry a 0.75 m recovery seat. Only the parachute pack mates to that seat. A 0.75 m tank uses an axial interface and cannot take its place. Keep this socket accessible when selecting an assembled capsule.
- **Radial.** Each Thunder side motor meets two lateral 0.54 m shoes on its host. Align both at once and mirror the preview for symmetry. Their spacing and clocking matter independently of the motor body diameter.

## VAB behavior to try

Select the open socket first. Show its type and diameter beside the highlighted face. Keep the family filter independent from size. Offer **Direct fit** in the existing filter menu. With the full list visible, show the required adapter path and added height before the pilot commits. The 6 m Thunder and 4.5 m Thunder share styling but still need a transition. Explain incompatible mount types in words. Leave placement, staging and adapter choice to the player.

The review's **VAB fit** tab exercises these outcomes with axial and recovery selectors. It does not edit a vehicle. Before enabling placement in the game, check bell and fin clearance, interstage shrouds, fairing volume, aerodynamic area, mass and symmetry on every size. The flight Wisp now has a 0.54 m bell exit. The optional tapered separator packages the required reducers as one staged joint. Standard separators still allow mixed-width builds.

## Crew scale

Use the same 1.95 m Terran suit in the lineup and cabins. Rotate the rig at the hips, knees, shoulders and elbows for seating. Keep both the helmet and EVA pack. The two-seat layout spaces seat centres 1.02 m apart. Subtract 120 mm radially from the cabin profile for shell and lining. At each seated mesh vertex, compare its radius with the inner wall at that height. The tightest radial margin is about 187 mm for Stratus and 134 mm for Zenith.

These measurements cover one static pose. Check arm reach, panel and harness space, hatch travel, emergency exit, and other pilot silhouettes before treating either cabin as a production interior.
