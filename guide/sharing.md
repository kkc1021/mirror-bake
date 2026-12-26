# Split shared geometry by use

Lookup: mbsharedmesh

One glTF mesh can be referenced from paths with opposite orientation. Never reverse the shared source in place. Prepare distinct destination geometry for each baked transform, or retain the original nodes and use renderer-side front-face handling. Splitting by determinant sign alone does not make world-space positions interchangeable.

A node with a negative local scale may still have a positive world determinant. Group by mesh only to diagnose reuse. Compute every bake action per path. Even two distinct meshes can reference the same accessor or byte range. A mesh reuse report is not an alias analysis of the buffers.
