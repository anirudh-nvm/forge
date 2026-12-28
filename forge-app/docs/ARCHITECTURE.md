# Forge Architecture

Version: 1.0


Status: Living Document


---


# Overview


Forge is built as a layered system.


Each layer owns one responsibility.


Every layer exposes a simple contract to the layer above it.


No layer reaches across another.


This allows every subsystem to evolve independently while keeping the overall system predictable, testable, and explainable.


---


# Architectural Principles


Forge follows seven architectural principles.


## 1. Single Responsibility


Every engine owns exactly one problem.


Examples


Scheduler


↓


Creates schedules.


Daily Reflection


↓


Explains behavior.


Trust Engine


↓


Measures consistency.


No engine performs another engine's job.


---


## 2. Deterministic Before Intelligent


Whenever a problem can be solved deterministically,
it should be.


Artificial Intelligence exists only where deterministic systems cannot reasonably provide value.


This keeps the system predictable, testable, and explainable.


---


## 3. AI Never Owns Correctness


Scheduling.


Validation.


Trust.


Learning.


Identity.


Memory.


All correctness belongs to deterministic systems.


Artificial Intelligence communicates.


It never decides.


---


## 4. Evidence Flows Forward


Every layer transforms evidence.


Nothing is discarded.


Conversation


↓


Plan


↓


Execution


↓


Archived Days


↓


Patterns


↓


Reflection


↓


Learning


↓


Adaptation


Each layer increases understanding.


None invent facts.


---


## 5. Human Approval


Forge never performs meaningful behavioral changes automatically.


Planning suggestions.


Schedule adaptations.


Behavioral experiments.


Everything requires user approval.


---


## 6. Explainability


Every decision should be traceable.


If Forge schedules something,
it should explain why.


If Forge suggests something,
it should explain the evidence.


---


## 7. Composability


Every engine should be independently testable.


Every engine should expose a minimal public interface.


Every engine should be replaceable without affecting the remainder of the system.


---


# System Architecture


Forge consists of ten major layers.


Life Direction


↓


Goals


↓


Projects


↓


Tasks


↓


Planning


↓


Execution


↓


Observation


↓


Reflection


↓


Learning


↓


Adaptation


---


# Layer 1 — Identity


Purpose


Represents who the user wants to become.


Contains


Life Directions


Goals


Projects


Tasks


Responsibilities


• Long-term structure


• Meaning


• Progress tracking


Does NOT


Schedule work.


---


# Layer 2 — Planning


Purpose


Transform natural language into a valid daily plan.


Contains


Sentence Splitter


Entity Extractor


Naming


When


Place


Day Edges


Not Doing


Other Day


Event Defaults


Read Plan


Their Calendar, when they allow it


Scheduler


Responsibilities


Understand.


Say what is left out, and why.


Schedule.


Guarantee correctness.


---


# Layer 3 — Execution


Purpose


Protect commitments during the day.


Contains


Session Engine


Promises


Trust Engine


Lifecycle Engine


Place Changes


Reminders


Responsibilities


Countdowns.


Session state.


Trust.


Schedule adjustments.


---


# Layer 4 — Observation


Purpose


Remember reality.


Contains


Archived Days


Storage


Responsibilities


Persist facts.


Never interpret.


---


# Layer 5 — Reflection


Purpose


Understand behavior.


Contains


Noticing


Daily Reflection


Weekly Letter


Responsibilities


Detect patterns.


Generate insights.


Communicate observations.


Never modify planning.


---


# Layer 6 — Learning


Purpose


Measure experiments.


Contains


Timing Learning


Experiment Engine


Responsibilities


Create hypotheses.


Measure outcomes.


Generate learning.


---


# Layer 7 — Adaptation


Purpose


Improve future planning.


Contains


Learning Flow


Responsibilities


Generate adaptation proposals.


Require approval.


Persist successful preferences.


---


# Information Flow


The system follows one directional flow.


Identity


↓


Planning


↓


Execution


↓


Archived Days


↓


Patterns


↓


Reflection


↓


Experiments


↓


Learning


↓


Adaptation


↓


Planning


This forms a closed behavioral feedback loop.


---


# Engine Responsibilities


## Scheduler


Owns


Schedule generation.


Guarantees


No overlaps.


Chronological ordering.


Constraint satisfaction.


Never


Uses AI.


---


## Place Changes


Owns


Changing a day that is already planned.


Guarantees


Times they gave are kept exactly.


Nothing overlaps, and nothing lands in the past.


Nothing disappears unseen.


Never


Changes what is on their calendar.


---


## Session Engine


Owns


Session lifecycle.


Guarantees


Correct state transitions.


---


## Trust Engine


Owns


Consistency measurement.


Guarantees


Trust always remains between 0 and 100.


---


## Lifecycle Engine


Owns


Opening Forge, and ending a day.


Guarantees


Every planned day is archived as it stood when it ended.


---


## Timing Learning


Owns


Behavioral mathematics.


Guarantees


Deterministic calculations.


Never


Generates advice.


---


## Noticing


Owns


Turning patterns into observations.


Guarantees


Every observation is backed by evidence, and none is repeated after "not now".


---


## Daily Reflection


Owns


The look back at the end of a day.


Guarantees


Observations remain grounded in deterministic evidence.


Never


Schedules.


Never


Calculates statistics.


---


## Experiment Engine


Owns


Behavioral experiments.


Guarantees


Every experiment has measurable outcomes.


---


## Learning Flow


Owns


When Forge brings up what it has learned.


Guarantees


Every change requires user approval.


Never


Changes a plan by itself.


---


# Storage


Persistent state is divided by responsibility.


forge:today_plan


forge:current_session


forge:day_archives


forge:trust_score


forge:experiments


forge:identity


forge:told_memories


Every key lives in StorageEngine.


---


# Testing Philosophy


Forge prioritizes deterministic correctness.


Every engine should be testable without rendering the UI.


Current philosophy


Pure Functions


↓


Engine Tests


↓


The Whole App, On A Pretend Phone


Business logic should never depend on React components.


---


# Error Handling


Forge fails safely.


A change that doesn't fit leaves the plan as it was.


AI failures fall back gracefully.


One damaged entry never costs the others.


Every subsystem should degrade without affecting unrelated systems.


---


# AI Boundary


Artificial Intelligence is permitted only in conversation, and inside the Reflection layer.


AI may


• Understand what they say, write and show


• Explain patterns


• Generate encouragement


• Suggest experiments


• Rewrite deterministic observations


AI may never


• Schedule


• Calculate


• Validate


• Adapt automatically


• Modify trust


• Invent evidence


---


# Invariants


These conditions must always remain true.


Scheduler


✓ No overlapping commitments.


✓ Chronological order.


✓ Fixed commitments protected.


Place Changes


✓ Applied only after their tap.


✓ No overlaps.


✓ Their calendar cannot move.


Trust Engine


✓ Trust ∈ [0,100].


Archived Days


✓ Facts only.


Reflection


✓ Evidence before interpretation.


Adaptation


✓ User approval required.


---


# Future Evolution


The architecture intentionally separates deterministic systems from intelligent systems.


Future work should extend existing layers rather than merge responsibilities.


New integrations (Health, GitHub, Screen Time, Weather) should contribute evidence to the Observation layer.


Everything above should continue functioning without modification.


---


# Final Principle


Forge is designed as a closed-loop behavioral operating system.


It continuously transforms


identity


into


daily action,


daily action


into


evidence,


evidence


into


learning,


and learning


into


better future decisions.


Every subsystem exists to strengthen that loop.
