## Summary

<!-- What does this PR do? One paragraph. -->

## Type

- [ ] New analyzer
- [ ] Bug fix (existing analyzer or parser)
- [ ] Test improvement
- [ ] Documentation
- [ ] Refactor / cleanup
- [ ] Dependency update

## Changes

<!-- List the specific changes made -->

- 

## Test Coverage

- [ ] All existing tests pass (`npm test`)
- [ ] Added tests for new behaviour
- [ ] Coverage did not decrease (`npm run test:coverage`)

## CHANGELOG

<!-- Copy what you added to CHANGELOG.md under [Unreleased] -->

---

### Analyzer checklist (skip if not an analyzer PR)

- [ ] The detection has minimal false positives
- [ ] The finding `detail` is accurate and shows real numbers
- [ ] The code snippet uses real vurb.ts API syntax
- [ ] At least 3 test cases (2 triggering + 1 non-triggering)
- [ ] The new `AnalysisCategory` is added to `types.ts` (if new category)
- [ ] The analyzer is wired into `analyzeResponse()` in `analyzers.ts`
