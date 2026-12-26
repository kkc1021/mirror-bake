# Swap corners without splitting the vertex data

Lookup: mbcorners

For indexed TRIANGLES, write (i0,i2,i1) for each input (i0,i1,i2) when reversing. For a non-indexed primitive, either create explicit indices or swap the second and third full rows of each consecutive triple. A row includes positions, normals, tangents, all UV sets, colors, and any custom per-vertex data. Interleaved or shared accessors require care. This planner never changes bytes.

Strips and fans have different assembly rules. Expand them with a tested converter before applying this independent-triangle recipe. For two-sided material, preserving front/back semantics still matters.
