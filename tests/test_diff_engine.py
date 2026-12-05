"""
Automated unit tests validating the Myers Diff algorithm properties and edge cases.
Matches the logic implemented in src/js/diff-engine.js.
"""
import re

def tokenize_line(line):
    if not line:
        return []
    return re.findall(r'[A-Za-z0-9_]+|\s+|[^\sA-Za-z0-9_]', line)

def myers_diff(a, b):
    n, m = len(a), len(b)
    if n == 0 and m == 0:
        return []
    if n == 0:
        return [{'type': 'insert', 'oldIndex': -1, 'newIndex': j, 'val': b[j]} for j in range(m)]
    if m == 0:
        return [{'type': 'delete', 'oldIndex': i, 'newIndex': -1, 'val': a[i]} for i in range(n)]

    prefix = 0
    while prefix < n and prefix < m and a[prefix] == b[prefix]:
        prefix += 1

    suffix = 0
    while suffix < (n - prefix) and suffix < (m - prefix) and a[n - 1 - suffix] == b[m - 1 - suffix]:
        suffix += 1

    a_mid = a[prefix : n - suffix]
    b_mid = b[prefix : m - suffix]
    n_mid, m_mid = len(a_mid), len(b_mid)

    ops = []
    for i in range(prefix):
        ops.append({'type': 'equal', 'oldIndex': i, 'newIndex': i, 'val': a[i]})

    if n_mid == 0 and m_mid > 0:
        for j in range(m_mid):
            ops.append({'type': 'insert', 'oldIndex': -1, 'newIndex': prefix + j, 'val': b_mid[j]})
    elif m_mid == 0 and n_mid > 0:
        for i in range(n_mid):
            ops.append({'type': 'delete', 'oldIndex': prefix + i, 'newIndex': -1, 'val': a_mid[i]})
    elif n_mid > 0 and m_mid > 0:
        max_d = n_mid + m_mid
        v_size = 2 * max_d + 1
        v = [-1] * v_size
        v[max_d + 1] = 0
        trace = []

        found = False
        for d in range(max_d + 1):
            trace.append(list(v))
            for k in range(-d, d + 1, 2):
                if k == -d or (k != d and v[max_d + k - 1] < v[max_d + k + 1]):
                    x = v[max_d + k + 1]
                else:
                    x = v[max_d + k - 1] + 1
                y = x - k
                while x < n_mid and y < m_mid and a_mid[x] == b_mid[y]:
                    x += 1
                    y += 1
                v[max_d + k] = x
                if x >= n_mid and y >= m_mid:
                    found = True
                    break
            if found:
                break

        # Backtrack
        x, y = n_mid, m_mid
        mid_ops = []
        for d in range(len(trace) - 1, -1, -1):
            v_step = trace[d]
            k = x - y
            if k == -d or (k != d and v_step[max_d + k - 1] < v_step[max_d + k + 1]):
                prev_k = k + 1
            else:
                prev_k = k - 1
            prev_x = v_step[max_d + prev_k]
            prev_y = prev_x - prev_k

            while x > prev_x and y > prev_y:
                x -= 1
                y -= 1
                mid_ops.append({'type': 'equal', 'oldIndex': prefix + x, 'newIndex': prefix + y, 'val': a_mid[x]})

            if d > 0:
                if x == prev_x:
                    y -= 1
                    mid_ops.append({'type': 'insert', 'oldIndex': -1, 'newIndex': prefix + y, 'val': b_mid[y]})
                else:
                    x -= 1
                    mid_ops.append({'type': 'delete', 'oldIndex': prefix + x, 'newIndex': -1, 'val': a_mid[x]})

        mid_ops.reverse()
        ops.extend(mid_ops)

    for s in range(suffix):
        i = n - suffix + s
        j = m - suffix + s
        ops.append({'type': 'equal', 'oldIndex': i, 'newIndex': j, 'val': a[i]})

    return ops

def test_all():
    # Case 1: Identical
    t1 = myers_diff(["a", "b", "c"], ["a", "b", "c"])
    assert all(op['type'] == 'equal' for op in t1)
    assert len(t1) == 3

    # Case 2: Pure insertion
    t2 = myers_diff([], ["x", "y"])
    assert all(op['type'] == 'insert' for op in t2)
    assert len(t2) == 2

    # Case 3: Pure deletion
    t3 = myers_diff(["x", "y"], [])
    assert all(op['type'] == 'delete' for op in t3)
    assert len(t3) == 2

    # Case 4: Mid change
    t4 = myers_diff(["hello", "old", "world"], ["hello", "new", "world"])
    types = [op['type'] for op in t4]
    assert types == ['equal', 'delete', 'insert', 'equal'], f"Got {types}"

    # Case 5: Word tokenization
    toks = tokenize_line("const foo = 42; // note")
    assert "const" in toks and "foo" in toks and "42" in toks

    print("All Python Myers algorithm verification tests PASSED!")

if __name__ == '__main__':
    test_all()
