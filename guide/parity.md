# Bake a path, not a node

Lookup: mborientation

Target operation: bake every ancestor and the mesh node into positions, leaving an identity transform. Form the world linear part A by multiplying parent first, child second. Translation cannot change orientation. For an invertible A with negative determinant, swap corners 1 and 2 once in every independent triangle. For positive determinant retain the order. Two reflections cancel. A single negative scale on the child can be canceled by its parent.

For a scene that still carries its original nodes, leave the mesh alone. The renderer uses the global determinant when choosing its front face. Reversing indices as well would compensate twice. A two-sided material can hide a culling mistake while leaving incorrect lighting.
