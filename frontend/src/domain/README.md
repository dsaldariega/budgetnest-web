# Domain layer

Pure financial rules, validation, and cross-feature calculations belong here. Domain modules must not import React, Next.js, Dexie, Supabase, or browser APIs. Keep currency arithmetic in integer minor units and add deterministic tests for each rule.
