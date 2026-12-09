// A wall vent: a bevelled plate with seven slots cut through it.
export default ({ box, cut, at }) =>
    cut(
        box([1.2, 0.6, 0.1], { bevel: 0.01 }),
        ...[0, 1, 2, 3, 4, 5, 6].map((i) =>
            at(box([0.08, 0.45, 0.2]), [i * 0.16 - 0.48, 0, 0]),
        ),
    );
