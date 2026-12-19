package com.bossxor.robotflow;

import java.util.function.IntSupplier;

/** UI-thread gate: lifecycle and result display can observe the same completed attempt. */
public final class AttemptReward {
    private Integer value;

    public int awardOnce(IntSupplier persist) {
        if (value == null) value = persist.getAsInt();
        return value;
    }

    public void reset() { value = null; }
}
