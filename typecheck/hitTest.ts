// A hit test is told whether its drawing is stranded, as the drawing is: a
// default would test the nearer node ends where a force layout draws a link
// into the ends its strands name. Both hit tests are told what the drawing
// folded, which draws nothing, and a link's whether the layout holds the
// reference straight, which lifts a link that turns strand. So no key of
// Drawn is optional: a host states each, or reads them all off the drawing
// with drawnOf.
import type { Drawn } from '../src/util/hitDetection'

type Holds<T extends true> = T

export type HitTestStatesEveryKey = Holds<
  Required<Drawn> extends Drawn
    ? Drawn extends Required<Drawn>
      ? true
      : false
    : false
>
