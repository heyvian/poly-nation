const MODULE_PLACEMENT = {
  "title": "How managers place a module.",
  "lead": "Rule out bays that cannot take the module, then compare the ones that fit.",
  "stages": [
    {
      "title": "Set up the request",
      "cards": [
        {"title": "Add, move or reassign", "text": "Infinite Rinse, Firehall, Senior Care, Daycare or Love Hotel."},
        {"title": "Check the inventory", "text": "Keep the area cap and total module count. Update programme counts."},
        {"title": "Keep a pinned bay?", "text": "Pin a usable bay. Recheck the closest match if the bay count changes."}
      ]
    },
    {
      "title": "Screen the bays",
      "cards": [
        {"title": "Availability", "text": "Check level and bay. Skip occupied or reserved bays."},
        {"title": "Public approach", "text": "Clear the corridor, entry, stairs, lifts and lobby."},
        {"title": "Building clearance", "text": "Clear the slide, climb, roof access and structural openings."},
        {"title": "Site clearance", "text": "Clear canal and neighbours. Reserve the Firehall crew route and wing."}
      ]
    },
    {
      "title": "Apply the Firehall rules",
      "note": "Other programmes continue to ranking.",
      "cards": [
        {"title": "Start at grade", "text": "Firehall counts on upper floors cannot exceed the floor below."},
        {"title": "Fit the stack", "text": "Upper pins reserve space below. Prefer the canal hall side."},
        {"title": "If the stack fails", "text": "Remove the highest unsupported pin first. Record unplaced modules.", "tone": "blocked"}
      ]
    },
    {
      "title": "Rank the bays that fit",
      "note": "Keep inventory, pinned bays and Firehall floor counts fixed as you compare swaps.",
      "cards": [
        {"title": "Attract", "text": "Prefer nearby rooms and modules, beside or stacked. Closer nodes strengthen it.", "tone": "preferred"},
        {"title": "Repel", "text": "Penalize same-floor module and core conflicts. Flag any that remain.", "tone": "blocked"},
        {"title": "Neutral", "text": "No pair preference. Access and other rules still count."},
        {"title": "Cluster · optional", "text": "Per programme, group rooms and align and stack modules along their frontage.", "tone": "preferred"}
      ]
    },
    {
      "title": "Test the fitted arrangement",
      "cards": [
        {"title": "Can they share a lobby?", "text": "Check both room areas and clear the doors, seating and docks. Otherwise keep separate thresholds."},
        {"title": "Is there a conflict?", "text": "Check flagged rooms and bays. Try another fit or revise a pin with the same inventory."},
        {"title": "What can stay open?", "text": "Keep reserved bays clear. Eligible bays can stay open or take a balcony, garden or retail use."}
      ]
    }
  ],
  "result": "Confirm the bay or record why the module remains unplaced.",
  "note": "Compare layouts with the same inventory and one changed rule at a time."
};
