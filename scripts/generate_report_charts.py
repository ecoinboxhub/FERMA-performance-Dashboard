import json, sys, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

inp, out1, out2 = sys.argv[1], sys.argv[2], sys.argv[3]
cfg = json.load(open(inp, "r", encoding="utf-8"))
GREEN = "#0A5D33"
GOLD = "#C7A149"
MUTED = "#5E6A62"


def style(ax):
    ax.set_facecolor("white")
    for spine in ["top", "right", "left"]:
        ax.spines[spine].set_visible(False)
    ax.spines["bottom"].set_color("#D8DEDA")
    ax.tick_params(colors=MUTED, labelsize=9, length=0)
    ax.yaxis.grid(True, color="#EEF1EF", linewidth=0.8)
    ax.set_axisbelow(True)


awarded = max(0, float(cfg.get("awarded") or 0))
completed = max(0, float(cfg.get("completed") or 0))
labels = ["Awarded", "Completed"]
values = [awarded, completed]
fig, ax = plt.subplots(figsize=(7.6, 4.4), dpi=130)
style(ax)
bars = ax.bar(labels, values, width=0.46, color=[GREEN, GOLD], zorder=3)
ax.set_ylim(0, max(values + [1]) * 1.18)
for b, v in zip(bars, values):
    ax.text(b.get_x() + b.get_width() / 2, v + max(values + [1]) * 0.025,
            f"{int(round(v)):,}", ha="center", va="bottom", fontsize=11, fontweight="bold", color="#1B1B1B")
ax.set_ylabel("Projects", color=MUTED, fontsize=9)
fig.tight_layout(pad=1.2)
fig.savefig(out1, facecolor="white")
plt.close(fig)

zones = cfg.get("zones") or []
names = [str(z[0]) for z in zones][:6]
vals = [max(0.0, float(z[1] or 0)) for z in zones][:6]
if not names:
    names, vals = ["No zone data"], [0]
fig, ax = plt.subplots(figsize=(8.8, 4.2), dpi=130)
style(ax)
y = np.arange(len(names))
bars = ax.barh(y, vals, height=0.56, color=GREEN, zorder=3)
ax.set_yticks(y)
ax.set_yticklabels(names, fontsize=9, color="#1B1B1B")
ax.invert_yaxis()
ax.set_xlim(0, max(vals + [1]) * 1.2)
for b, v in zip(bars, vals):
    ax.text(v + max(vals + [1]) * 0.015, b.get_y() + b.get_height() / 2,
            f"{v:,.2f}", va="center", ha="left", fontsize=9, fontweight="bold", color="#1B1B1B")
ax.set_xlabel("Value (NGN billion)", color=MUTED, fontsize=9)
fig.tight_layout(pad=1.2)
fig.savefig(out2, facecolor="white")
plt.close(fig)

print(out1, out2)
