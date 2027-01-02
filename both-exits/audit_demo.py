"""Three synthetic checks for Can a Driving World Model Take Both Exits?

Run: python3 audit_demo.py
Reference: https://arxiv.org/abs/2612.20678

These small constructed examples illustrate the math. The script contains
no driving records, model output, or results from the empirical test sets.
"""

from math import hypot, isclose


def slack(s, direction):
    """Clearance for a synthetic fork with two rays meeting at a right angle.

    The requested ray is the x-axis, the other exit is the positive y-axis,
    and the approach is the negative x-axis. Swapping axes gives the second
    request. The command departs a little from its target ray, at unit speed.
    """
    x, y = s * direction[0], s * direction[1]
    distance_to_request = abs(y)
    distance_to_other = min(abs(x), hypot(x, y))
    return min(4.0 - distance_to_request,
               (distance_to_other - distance_to_request - 1.5) / 2)


def certify(left, right, direction, depth=12):
    """Proposition 1. A failed sufficient check does not certify failure."""
    low = slack(left, direction)
    high = slack(right, direction)
    if low + high >= right - left:
        return True
    if depth == 0 or min(low, high) < 0:
        return False
    middle = (left + right) / 2
    return (certify(left, middle, direction, depth - 1)
            and certify(middle, right, direction, depth - 1))


def four_way(scores):
    """Theorem 1. Rows block straight/turn. Columns request turn/straight.

    All entries are signed distances from the prescribed decision line.
    Each success is strict. Zero passes neither GO nor WAIT.
    """
    (a, b), (c, d) = scores
    scene = (a + b - c - d) / 4
    command = (a - b + c - d) / 4
    interaction = (a - b - c + d) / 4
    small, large = sorted((abs(scene), abs(command)))
    return {
        "offset": (a + b + c + d) / 4,
        "scene": scene,
        "command": command,
        "interaction": interaction,
        "correct_at_zero": sum(score > 0 for score in (a, -b, -c, d)),
        "distance_to_monotone_sum": max(0.0, abs(interaction) - small),
        "best_threshold_margin": interaction - large,
        "fixed_threshold_margin": min(a, -b, -c, d),
    }


def observer_bound(first_reading, second_reading):
    """Both observations measure one unknown travel distance."""
    return abs(first_reading - second_reading) / 2


if __name__ == "__main__":
    # Both rays use the same local coordinates by reflection about y = x.
    directions = [(1.0, 0.0), (0.96, 0.28)]
    assert all(isclose(hypot(*v), 1.0) for v in directions)
    assert all(certify(4.0, 10.0, v) for v in directions)
    assert not certify(0.0, 1.0, directions[0])
    print("Synthetic fork: both requests are certified throughout [4, 10] m.")

    cases = {
        "additive": ((3, 1), (1, -1)),
        "interaction but monotone sum": ((5, -1), (-1, -3)),
        "bias trap": ((5, -5), (1, -1)),
        "late stop": ((3, 1), (1, 3)),
        "early stop": ((1, -1), (-1, 1)),
    }
    for label, table in cases.items():
        print(label, four_way(table))
    assert four_way(cases["additive"])["interaction"] == 0
    probe = four_way(cases["interaction but monotone sum"])
    assert probe["interaction"] != 0 and probe["distance_to_monotone_sum"] == 0
    probe = four_way(cases["bias trap"])
    assert (probe["offset"], probe["scene"], probe["command"], probe["interaction"]) == (0, 0, 3, 2)
    assert probe["distance_to_monotone_sum"] == 2 and probe["best_threshold_margin"] == -1
    assert probe["correct_at_zero"] == 2
    shifted = four_way(cases["late stop"])
    assert shifted["best_threshold_margin"] > 0 >= shifted["fixed_threshold_margin"]
    assert shifted["correct_at_zero"] == 2
    early = four_way(cases["early stop"])
    assert early["fixed_threshold_margin"] > 0 and early["correct_at_zero"] == 4

    error = observer_bound(9.0, 1.0)
    assert error == 4.0
    print("One fixed forecast, readings 9 m and 1 m: at least one error is >= 4 m.")
