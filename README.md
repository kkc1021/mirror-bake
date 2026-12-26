# Mirror Bake

**Which copy of a shared glTF mesh will turn inside out when its transforms are baked?** Mirror Bake gives a per-instance plan and a portable, offline record of the exact input and the rule used. It never changes your asset.

![Three signs share one mesh. After flattening, the middle sign disappears. Correcting its five triangles restores all fifteen front faces.](examples/signs.svg)

Open **[index.html](index.html)** locally to switch between the two diagrams, inspect a static glTF or GLB and save a JSON plan. English and 简体中文 are included. The diagram uses the built-in sign. The table uses your selected file. The viewer has no external dependencies.

## Reproduce the case

```sh
node cli.mjs examples/mirrors.gltf
```

| Path | Local sign | World sign | Bake to identity |
| --- | --- | --- | --- |
| 0 | + | + | Keep order and tangent w |
| 1 → 2 | + | − | Swap corners 1 and 2, negate tangent w |
| 3 → 4 | − | + | Keep order and tangent w |

All three nodes use mesh 0. Looking only at the child gets both nested cases wrong. Editing the shared index buffer would also break two good instances. Emit separate baked copies. If you keep the original node transforms, leave the mesh intact.

## Check the evidence

Tested with Node 24.24.0 and pnpm 11.25.0. Only the dependency install needs a registry. The commands below use local packages afterwards.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
node scripts/evidence.mjs
pnpm exec knolo receipt verify proof/scene.receipt.json --pack proof/mirror.v5
pnpm exec knolo receipt cite proof/scene.receipt.json --pack proof/mirror.v5
```

The [pin](proof/pin.json) for [mirror.v5](proof/mirror.v5) is

```text
sha256      87be57bbe54de80f56c50ea8be249ec574b9f8b5c3f4882f66a2401d432452c4
stateRoot   sha256-4cb3ca3a0195daf1f1f981792610a9a42be72a514d65f296d6066607f2295825
```

| Query | Evidence | CLI output |
| --- | --- | --- |
| [Which file and plan?](proof/case.md) | [Scene receipt](proof/scene.receipt.json) | [Verify](proof/scene.verify.json) · [Cite](proof/scene.cite.json) |
| [Why split the copies?](guide/sharing.md) | [Rule receipt](proof/rule.receipt.json) | [Verify](proof/rule.verify.json) · [Cite](proof/rule.cite.json) |

The [planner](lib/plan.mjs) computes a [report](proof/plan.json). A second layer uses the source file digest and compact report digest to make a case card. The [evidence runner](scripts/evidence.mjs) rebuilds the V5 image from six explicit [guide cards](guide/) plus that case in an empty temporary home. It compares the pin and policy, mounts by local digest, then uses the real Knolo MCP server over stdio. It checks each search result with `knolo_get`, checks a miss, and verifies both exported, caller-redacted receipts against the image. No model, registry publish, private memory, transcript or external URI is involved in replay.

**Try the failure case.** Change the first entry of node 1's matrix from −1 to 1 in a copy. The original receipt still verifies against its own pack. The file-specific check below refuses it with `CASE_MISMATCH`. The tests also swap two valid receipts under the same pin. The host rejects the wrong query.

```sh
node scripts/evidence.mjs --verify changed.gltf proof
```

The receipt establishes retrieval integrity. The local comparison establishes that a particular file and plan match the record. Neither establishes that the geometry is correct. Reviewers can check geometry independently.

## Inspect a different file

```sh
node cli.mjs my-scene.glb --scene 0
node scripts/evidence.mjs --record my-scene.glb scratch --scene 0
node scripts/evidence.mjs --verify my-scene.glb scratch --scene 0
```

Choose an empty or new output directory. The resulting record includes digests, counts, node and mesh indices, the plan and the lookup terms. Keep it private if these facts are sensitive. It omits names, absolute paths and the original asset. An external buffer can change without changing the JSON file. The file digest covers exactly the bytes you pass in.

Exit 0 means the requested checks ran without a hold. Exit 2 means an instance needs review or the input is unsupported. Exit 1 means an invocation, I/O or proof error. A hold can have a valid receipt. The tool makes no write recommendation for that instance.

## Independent checks

* The original sample includes positions, indices, normals, UVs, tangents and a small tilted normal texture. The Khronos validator reported zero warnings and errors.
* [Geometry tests](tests/geometry.test.mjs) include 4,096 seeded cases with three rotations, non-uniform scales and both tangent signs. A quaternion vector calculation checks the winding and bitangent hemisphere independently of the determinant implementation.
* [Blender 5.3.1](examples/blender-reference.json) found five reversed triangles and five inverted first-corner bitangents on the middle instance, zero on the others. An additional rotated child under a non-uniform reflected parent survives a GLB export and changes the expected reversal count to two. Run the optional check in a fresh directory from the repository root.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender_probe.py -- blender-check
node scripts/check-blender.mjs blender-check
```

## Boundaries and sources

One static glTF 2.0 scene with independent triangles. Metadata only. The planner declines animation, skinning, morphs, required extensions and GPU instancing. Use the Khronos validator separately for payloads. Numerical and input limits are in [the hold policy](guide/conditioning.md) and [the scope note](guide/limits.md). The standalone page supports 256 MiB files with at most 32 MiB of JSON and up to 4,096 scenes.

See [Khronos glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#meshes-overview), [the tangent-frame derivation](guide/frame.md) and Knolo's [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified answer guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md).

Original code, guide text and synthetic fixtures created and tested by OpenAI Codex with the account owner's authorization. No human review claimed. Standalone Lane 3 entry for [Knolo #294](https://github.com/HiveForensics-AI/knolo-core/issues/294). Licensed under [Apache-2.0](LICENSE).
