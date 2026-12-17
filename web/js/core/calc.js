/* Calculations. Pure functions over plain records; every result is reproducible from visible inputs. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var M = E.model;

  function round(n, d) { var p = Math.pow(10, d === undefined ? 2 : d); return Math.round(n * p) / p; }
  function sum(a, f) { return a.reduce(function (s, x) { return s + f(x); }, 0); }

  /* Real records win. Demo records are used only when there is nothing real, and are flagged. */
  function calcSet(records) {
    var real = records.filter(function (r) { return r.label !== 'mock'; });
    return real.length ? { rows: real, demo: false } : { rows: records, demo: records.length > 0 };
  }

  /* ---- ACA ---- */
  function gpa(courses) {
    var graded = courses.filter(function (c) { return c.gradePoints !== null && c.credits > 0; });
    var credits = sum(graded, function (c) { return c.credits; });
    return { gpa: credits ? round(sum(graded, function (c) { return c.credits * c.gradePoints; }) / credits, 3) : null,
      credits: credits, courses: graded.length, ungraded: courses.length - graded.length };
  }
  /* GPA scenario with grade replacement. Repeated-course credits stay in the denominator;
     only the quality-point difference (new minus old grade) is applied. */
  function requiredAverageWithReplacement(curGpa, curCredits, replacements, newCredits, target, scaleMax) {
    if (!isFinite(curGpa) || !(curGpa >= 0) || !(curCredits > 0) || !(newCredits >= 0) ||
        !isFinite(target) || !(scaleMax > 0) || target < 0 || target > scaleMax || curGpa > scaleMax ||
        !Array.isArray(replacements)) return { error: 'bad-input' };
    var seen = {}, replacementCredits = 0, adjustment = 0;
    for (var i = 0; i < replacements.length; i++) {
      var r = replacements[i] || {}, credits = Number(r.credits), oldPoints = Number(r.oldGradePoints), newPoints = Number(r.newGradePoints);
      if (!(credits > 0) || !isFinite(credits) || !isFinite(oldPoints) || !isFinite(newPoints) ||
          oldPoints < 0 || newPoints < 0 || oldPoints > scaleMax || newPoints > scaleMax) return { error: 'bad-replacement' };
      var key = String(r.courseId || '').trim().toLocaleLowerCase();
      if (key && seen[key]) return { error: 'duplicate-replacement' };
      if (key) seen[key] = true;
      replacementCredits += credits;
      adjustment += credits * (newPoints - oldPoints);
    }
    if (replacementCredits > curCredits + 1e-9) return { error: 'replacement-credits-exceed-current' };
    var adjustedQualityPoints = curGpa * curCredits + adjustment;
    if (adjustedQualityPoints < -1e-9 || adjustedQualityPoints > scaleMax * curCredits + 1e-9) return { error: 'replacement-out-of-range' };
    var adjustedGpa = round(adjustedQualityPoints / curCredits, 3);
    var totalCredits = curCredits + newCredits;
    var bestPossible = round((adjustedQualityPoints + scaleMax * newCredits) / totalCredits, 3);
    var needed = newCredits > 0 ? (target * totalCredits - adjustedQualityPoints) / newCredits : null;
    return { adjustedGpa: adjustedGpa, adjustedCredits: curCredits, replacementCredits: round(replacementCredits, 3),
      replacementCount: replacements.length, needed: needed === null ? null : round(needed, 3),
      reachable: needed === null ? adjustedGpa >= target : needed <= scaleMax + 1e-9,
      alreadyMet: needed === null ? adjustedGpa >= target : needed <= 0,
      bestPossible: bestPossible };
  }

  /* Average points needed on `newCredits` to end at `target`. Inputs come from the owner. */
  function requiredAverage(curGpa, curCredits, newCredits, target, scaleMax) {
    if (!(newCredits > 0) || !(curCredits >= 0) || !isFinite(curGpa) || !isFinite(target)) return { error: 'bad-input' };
    var need = (target * (curCredits + newCredits) - curGpa * curCredits) / newCredits;
    return { needed: round(need, 3), reachable: need <= scaleMax + 1e-9, alreadyMet: need <= 0,
      bestPossible: round((curGpa * curCredits + scaleMax * newCredits) / (curCredits + newCredits), 3) };
  }
  function pct(a) { return a.score !== null && a.maxScore > 0 ? a.score / a.maxScore * 100 : null; }
  function courseSummaries(courses, assessments, sessions, questions, today) {
    return courses.map(function (c) {
      var as = assessments.filter(function (a) { return a.courseId === c.id; });
      var taken = as.filter(function (a) { return pct(a) !== null; });
      var upcoming = as.filter(function (a) { return pct(a) === null && a.date && a.date >= today; })
        .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var ss = sessions.filter(function (s) { return s.courseId === c.id; });
      var recent = ss.filter(function (s) { return s.date && M.daysBetween(s.date, today) <= 14 && M.daysBetween(s.date, today) >= 0; });
      var qs = questions.filter(function (q) { return q.courseId === c.id; });
      var att = sum(qs, function (q) { return q.attempts || 0; });
      return {
        course: c, avgPct: taken.length ? round(sum(taken, pct) / taken.length, 1) : null, takenCount: taken.length,
        next: upcoming[0] || null, daysToNext: upcoming[0] ? M.daysBetween(today, upcoming[0].date) : null,
        minutes14: sum(recent, function (s) { return s.minutes; }),
        lowConfidence: ss.filter(function (s) { return Number(s.confidence) <= 2; }).map(function (s) { return s.title; }),
        quizPct: att ? round(sum(qs, function (q) { return q.correct || 0; }) / att * 100, 0) : null, questionCount: qs.length
      };
    });
  }
  /* Order: exam sooner first; then weaker average; then less recent study. Explains why via `reasons`. */
  function studyPriorities(summaries) {
    return summaries.filter(function (s) { return s.course.status !== 'Completed'; }).map(function (s) {
      var reasons = [];
      if (s.next && s.daysToNext <= 14) reasons.push('exam-soon');
      if (s.avgPct !== null && s.avgPct < 60) reasons.push('low-average');
      if (s.quizPct !== null && s.quizPct < 60) reasons.push('weak-quiz');
      if (s.lowConfidence.length) reasons.push('low-confidence');
      if (s.minutes14 === 0 && s.next) reasons.push('no-recent-study');
      return { s: s, reasons: reasons };
    }).sort(function (a, b) {
      return (b.reasons.length - a.reasons.length) || ((a.s.daysToNext === null ? 9999 : a.s.daysToNext) - (b.s.daysToNext === null ? 9999 : b.s.daysToNext));
    });
  }
  /* Evidence-based operating metrics. Completion counts come from audit status transitions,
     not from the current status alone, so historical Done records are not misreported as recent. */
  function taskPerformance(tasks, audit, today) {
    function recent(entry) {
      var date = String(entry && entry.at || '').slice(0, 10);
      if (!M.isDate(date)) return false;
      var age = M.daysBetween(date, today);
      return age >= 0 && age < 7;
    }
    function changedTo(status) {
      return function (entry) {
        return entry && entry.coll === 'tasks' && entry.action === 'update' && recent(entry) &&
          Array.isArray(entry.fields) && entry.fields.some(function (field) { return field && field.field === 'status' && field.after === status; });
      };
    }
    var events = Array.isArray(audit) ? audit : [];
    var open = tasks.filter(M.isOpen);
    return {
      created7d: events.filter(function (entry) { return entry && entry.coll === 'tasks' && entry.action === 'create' && recent(entry); }).length,
      started7d: events.filter(changedTo('In progress')).length,
      completed7d: events.filter(changedTo('Done')).length,
      reopened7d: events.filter(function (entry) {
        return changedTo('In progress')(entry) && entry.fields.some(function (field) { return field.field === 'status' && field.before === 'Done'; });
      }).length,
      open: open.length,
      active: open.filter(function (task) { return task.status === 'In progress'; }).length,
      blocked: open.filter(function (task) { return !!task.blocker; }).length,
      overdue: open.filter(function (task) { return !!task.due && task.due < today; }).length,
      doneTotal: tasks.filter(function (task) { return task.status === 'Done'; }).length
    };
  }

  /* Questions most worth reviewing: never tried first, then lowest success rate. */
  function quizQueue(questions, courseId, n) {
    return questions.filter(function (q) { return !courseId || q.courseId === courseId; }).map(function (q) {
      return { q: q, rate: q.attempts ? q.correct / q.attempts : -1 };
    }).sort(function (a, b) { return a.rate - b.rate || (a.q.attempts || 0) - (b.q.attempts || 0); })
      .slice(0, n || 10).map(function (x) { return x.q; });
  }

  /* ---- BUS ---- */
  function dealFigures(d) {
    if (d.qty === null || d.unitPrice === null || d.unitCost === null) return null;
    var revenue = d.qty * d.unitPrice, cost = d.qty * d.unitCost;
    return { revenue: round(revenue), cost: round(cost), margin: round(revenue - cost), marginPct: revenue ? round((revenue - cost) / revenue * 100, 1) : null };
  }
  /* Totals are kept apart per basis so an estimate is never added to an actual. Lost deals are excluded. */
  function dealTotals(deals) {
    var out = {};
    deals.filter(function (d) { return d.stage !== 'Lost' && d.basis; }).forEach(function (d) {
      var x = dealFigures(d); if (!x) return;
      var t = out[d.basis] = out[d.basis] || { revenue: 0, cost: 0, margin: 0, count: 0 };
      t.revenue = round(t.revenue + x.revenue); t.cost = round(t.cost + x.cost); t.margin = round(t.margin + x.margin); t.count++;
    });
    return out;
  }
  function inventoryValue(items) {
    var priced = items.filter(function (i) { return i.unitCost !== null; });
    return { value: round(sum(priced, function (i) { return i.qty * i.unitCost; })), unpriced: items.length - priced.length };
  }

  /* ---- FIN ---- */
  function signed(t) { return t.kind === 'Income' ? t.amount : -t.amount; }
  function finSummary(txs) {
    var out = {};
    txs.forEach(function (t) {
      if (!t.basis) return;
      var b = out[t.basis] = out[t.basis] || { income: 0, expense: 0, net: 0, count: 0, months: {}, categories: {} };
      if (t.kind === 'Income') b.income = round(b.income + t.amount); else b.expense = round(b.expense + t.amount);
      b.net = round(b.income - b.expense); b.count++;
      var m = (t.date || '').slice(0, 7) || 'undated';
      b.months[m] = round((b.months[m] || 0) + signed(t));
      if (t.kind === 'Expense') { var c = t.category || '-'; b.categories[c] = round((b.categories[c] || 0) + t.amount); }
    });
    return out;
  }
  /* Running cash balance by month from actual transactions only. Opening balance is not assumed. */
  function cashFlow(txs) {
    var months = finSummary(txs.filter(function (t) { return t.basis === 'Actual'; })).Actual;
    if (!months) return [];
    var run = 0;
    return Object.keys(months.months).sort().map(function (m) { run = round(run + months.months[m]); return { month: m, net: months.months[m], cumulative: run }; });
  }
  function budgetStatus(budgets, txs) {
    return budgets.map(function (b) {
      var spent = sum(txs.filter(function (t) {
        return t.kind === 'Expense' && t.basis === 'Actual' && (t.date || '').slice(0, 7) === b.month &&
          M.normalize(t.category) === M.normalize(b.title) && (!b.projectId || t.projectId === b.projectId);
      }), function (t) { return t.amount; });
      return { budget: b, spent: round(spent), left: round(b.amount - spent), over: spent > b.amount };
    });
  }
  function projectFinance(projectId, txs, deals) {
    var mine = txs.filter(function (t) { return t.projectId === projectId; });
    return { tx: finSummary(mine), deals: dealTotals(deals.filter(function (d) { return d.projectId === projectId; })) };
  }

  /* ---- HUM ---- */
  function habitStats(habit, logs, today) {
    var days = {};
    logs.filter(function (l) { return l.habitId === habit.id; }).forEach(function (l) { days[l.date] = true; });
    var last7 = 0, d;
    for (var i = 0; i < 7; i++) { d = new Date(Date.parse(today + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10); if (days[d]) last7++; }
    var streak = 0, cur = today;
    if (!days[cur]) cur = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
    while (days[cur]) { streak++; cur = new Date(Date.parse(cur + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10); }
    return { doneToday: !!days[today], last7: last7, streak: streak, total: Object.keys(days).length };
  }

  /* ---- OS: duplicate and overload checks (extends the Guard's T08 rule to Arabic text) ---- */
  var STOP = { and: 1, the: 1, 'for': 1, before: 1, 'with': 1, from: 1, into: 1, pilot: 1 };
  function tokens(name) {
    var out = {};
    (String(name).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).forEach(function (t) { if (t.length > 2 && !STOP[t]) out[t] = 1; });
    return out;
  }
  function duplicateTasks(tasks) {
    var open = tasks.filter(M.isOpen), pairs = [];
    for (var i = 0; i < open.length; i++) for (var j = i + 1; j < open.length; j++) {
      var a = tokens(open[i].title), b = tokens(open[j].title), ak = Object.keys(a), bk = Object.keys(b);
      var inter = ak.filter(function (k) { return b[k]; }).length, uni = ak.length + bk.length - inter;
      if (uni && inter / uni >= 0.5) pairs.push([open[i], open[j]]);
    }
    return pairs;
  }

  E.calc = { round: round, calcSet: calcSet, gpa: gpa, requiredAverage: requiredAverage, requiredAverageWithReplacement: requiredAverageWithReplacement, pct: pct, courseSummaries: courseSummaries,
    studyPriorities: studyPriorities, taskPerformance: taskPerformance, quizQueue: quizQueue, dealFigures: dealFigures, dealTotals: dealTotals, inventoryValue: inventoryValue,
    finSummary: finSummary, cashFlow: cashFlow, budgetStatus: budgetStatus, projectFinance: projectFinance, habitStats: habitStats,
    duplicateTasks: duplicateTasks, tokens: tokens };
})(typeof window !== 'undefined' ? window : globalThis);
