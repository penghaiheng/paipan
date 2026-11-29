<?php
// Run directly for PHP, or run node docs/check_dayun.js for cross-engine parity.
if (PHP_SAPI !== 'cli') exit(1);
error_reporting(E_ALL & ~E_WARNING & ~E_NOTICE);
require __DIR__ . '/../lib/class.paipan.php';
$p = new paipan();
$results = [];
foreach ([
    // Same natal pillars, different gender. January is still the previous 节气年.
    [0, 1999, 1, 'before', null, null],
    [0, 1999, 3, 'active', 0, 0],
    [0, 2009, 1, 'active', 0, 9],
    [0, 2009, 3, 'active', 1, 0],
    [0, 2089, 1, 'active', 8, 9],
    [0, 2089, 3, 'after', null, null],
    [1, 2009, 3, 'active', 1, 8],
] as [$gender, $year, $month, $status, $k, $i]) {
    $fm = $p->fatemaps($gender, 1990, 5, 8, 12);
    $target = $p->GetFortunePillars($year, $month, 15, 12);
    $panel = $p->GetFortuneDayun($fm, $target);
    $d = $k === null ? null : $fm['dy'][$k];
    $row = $d === null ? null : $d['ly'][$i];
    $decade = $d === null ? null : ['index' => $k, 'text' => $d['zfma'] . $d['zfmb'],
        'start_age' => (int)$d['zqage'], 'end_age' => (int)$d['zboz']];
    $yearly = $row === null ? null : ['year' => (int)$row['year'], 'text' => $row['lye'], 'age' => (int)$row['age']];
    $analysis = $p->AnalyzeFortuneAt($fm['tg'], $fm['dz'], $year, $month, 15, 12);
    if ($panel['effective_year'] !== $year - ($month === 1 ? 1 : 0) || $panel['status'] !== $status ||
        $panel['decade'] !== $decade || $panel['yearly'] !== $yearly ||
        $panel !== $p->GetFortuneDayun($fm, $analysis) ||
        $p->GetFortuneDayun($analysis['natal'], $target)['status'] !== 'unknown') {
        throw new RuntimeException("Unexpected 年表 for $gender/$year/$month");
    }
    $results[] = compact('gender', 'year', 'month', 'panel');
    if ($k !== null && $i === 8) {
        unset($fm['dy'][$k]['ly'][$i]); // An internal gap is neither before nor after.
        $panel = $p->GetFortuneDayun($fm, $target);
        if ($panel['status'] !== 'unknown' || $panel['decade'] !== null || $panel['yearly'] !== null) {
            throw new RuntimeException('Missing year must not be inferred');
        }
        $results[] = compact('gender', 'year', 'month', 'panel') + ['omit' => [$k, $i]];
    }
}
[$gender, $year, $month] = [0, 2009, 3];
$target = $p->GetFortunePillars($year, $month, 15, 12);
// Only the lookup runs with warnings promoted; the natal calendar has legacy cache warnings.
set_error_handler(static function ($severity, $message) {
    throw new ErrorException($message, 0, $severity);
});
$row = ['year' => $year, 'lye' => '己丑', 'age' => 20];
$d = ['zfma' => '癸', 'zfmb' => '未', 'zqage' => 20, 'zboz' => 29, 'ly' => [$row]];
foreach ([
    ['ly' => [['year' => $year]]],
    array_replace($d, ['ly' => [['year' => $year]]]),
    array_diff_key($d, ['zboz' => true]),
    array_replace($d, ['zfma' => ' ']),
    array_replace($d, ['ly' => [array_replace($row, ['age' => '20'])]]),
    array_replace($d, ['ly' => [array_replace($row, ['age' => 30])]]),
] as $bad) {
    $dy = [$bad];
    $panel = $p->GetFortuneDayun(['dy' => $dy], $target);
    if ($panel['status'] !== 'unknown' || $panel['decade'] !== null || $panel['yearly'] !== null) {
        throw new RuntimeException('Incomplete match must not be active');
    }
    $results[] = compact('gender', 'year', 'month', 'panel', 'dy');
}
restore_error_handler();
echo in_array('--json', $argv, true) ? json_encode($results) : "大运年表 PHP checks passed\n";
