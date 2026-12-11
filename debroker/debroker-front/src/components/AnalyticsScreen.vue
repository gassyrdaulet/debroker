<template>
  <div class="an">
    <!-- Выбор раздела -->
    <div class="picker" :class="{ open: pickerOpen }" ref="pickerEl">
      <button class="pk-btn" @click="pickerOpen = !pickerOpen">
        <span class="pk-ic"><Ic :name="curSection.icon" :size="18" /></span>
        <span class="pk-text">
          <b>{{ curSection.title }}</b>
          <small>{{ curSection.desc }}</small>
        </span>
        <span class="pk-chev"><Ic name="chevronDown" :size="18" /></span>
      </button>
      <transition name="pk">
        <div v-if="pickerOpen" class="pk-menu">
          <button
            v-for="s in SECTIONS"
            :key="s.key"
            class="pk-item"
            :class="{ on: s.key === section }"
            @click="choose(s.key)"
          >
            <span class="pk-ic"><Ic :name="s.icon" :size="17" /></span>
            <span class="pk-text">
              <b>{{ s.title }}</b>
              <small>{{ s.desc }}</small>
            </span>
            <Ic v-if="s.key === section" name="check" :size="18" />
          </button>
        </div>
      </transition>
    </div>
    <div v-if="pickerOpen" class="pk-backdrop" @click="pickerOpen = false"></div>

    <div v-if="loading && !ops.length" class="panel an-empty">Загрузка…</div>

    <template v-else>
      <!-- ================= ОБЗОР ================= -->
      <template v-if="section === 'overview'">
        <div class="kpis">
          <div class="kpi">
            <span class="kpi-label">Расходы</span>
            <b class="kpi-val num">{{ money(k.expense) }}</b>
            <span v-if="k.expenseDelta !== null" class="kpi-sub" :class="k.expenseDelta > 0 ? 'neg' : 'pos'">
              {{ arrow(k.expenseDelta) }} {{ Math.abs(k.expenseDelta) }}% к {{ prevLabel }}
            </span>
            <span v-else class="kpi-sub">нет данных за {{ prevLabel }}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">Доходы</span>
            <b class="kpi-val num">{{ money(k.income) }}</b>
            <span v-if="k.inflow > 0" class="kpi-sub">+ поступления {{ money(k.inflow) }}</span>
            <span v-else-if="k.incomeDelta !== null" class="kpi-sub" :class="k.incomeDelta >= 0 ? 'pos' : 'neg'">
              {{ arrow(k.incomeDelta) }} {{ Math.abs(k.incomeDelta) }}% к {{ prevLabel }}
            </span>
            <span v-else class="kpi-sub">нет данных за {{ prevLabel }}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">В среднем в день</span>
            <b class="kpi-val num">{{ money(k.perDay) }}</b>
            <span class="kpi-sub">за {{ elapsed }} {{ plural(elapsed, "день", "дня", "дней") }}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">Доходы − расходы</span>
            <b class="kpi-val num" :class="k.saved >= 0 ? 'pos' : 'neg'">
              {{ k.saved > 0 ? "+" : "" }}{{ money(k.saved) }}
            </b>
            <span v-if="k.income > 0 && k.saved >= 0" class="kpi-sub">
              отложено {{ Math.round((k.saved / k.income) * 100) }}% дохода
            </span>
            <span v-else-if="k.income > 0" class="kpi-sub neg">расходы больше доходов</span>
            <span v-else class="kpi-sub">доходов пока нет</span>
          </div>
        </div>

        <div v-if="k.forecast !== null" class="forecast">
          <div class="forecast-ic"><Ic name="forward" :size="18" /></div>
          <div class="forecast-main">
            <span>При таком темпе к концу месяца</span>
            <b class="num">{{ money(k.forecast) }}</b>
          </div>
          <div v-if="k.prevFull > 0" class="forecast-cmp">
            <span>{{ prevLabelCap }}</span>
            <b class="num">{{ money(k.prevFull) }}</b>
          </div>
        </div>

        <section class="panel">
          <div class="card-head">
            <h3>Выводы</h3>
            <span class="card-note">{{ monthName }}</span>
          </div>
          <div v-if="!insights.length" class="none">Пока мало данных для выводов</div>
          <div v-else class="rows">
            <div v-for="(t, i) in insights" :key="i" class="ins" :class="'t-' + t.tone">
              <span class="ins-ic"><Ic :name="t.icon" :size="16" /></span>
              <div class="ins-main">
                <b>{{ t.title }}</b>
                <span>{{ t.text }}</span>
              </div>
            </div>
          </div>
        </section>

        <section v-if="categories.length" class="panel">
          <div class="card-head">
            <h3>Главные категории</h3>
            <button class="link" @click="choose('expense')">все <Ic name="chevronRight" :size="14" /></button>
          </div>
          <div class="stack-bar">
            <span
              v-for="(c, i) in categories.slice(0, 5)"
              :key="c.key"
              :style="{ width: c.share * 100 + '%', background: color(i) }"
            ></span>
          </div>
          <div class="mini-legend">
            <span v-for="(c, i) in categories.slice(0, 5)" :key="c.key">
              <i :style="{ background: color(i) }"></i>{{ c.name }}
              <b class="num">{{ Math.round(c.share * 100) }}%</b>
            </span>
          </div>
        </section>
      </template>

      <!-- ================= РАСХОДЫ ================= -->
      <template v-else-if="section === 'expense'">
        <section class="panel">
          <div class="card-head">
            <h3>Куда уходят деньги</h3>
            <span class="card-note">нажмите на категорию</span>
          </div>

          <div v-if="!categories.length" class="none">Расходов за период нет</div>
          <template v-else>
            <div class="donut">
              <Doughnut :data="donutData" :options="donutOptions" />
              <div class="donut-center">
                <span>всего</span>
                <b class="num">{{ money(k.expense) }}</b>
                <small>{{ k.expenseCount }} {{ plural(k.expenseCount, "покупка", "покупки", "покупок") }}</small>
              </div>
            </div>

            <div class="rows">
              <div v-for="(c, i) in shownCategories" :key="c.key" class="cat-wrap">
                <button class="cat" :class="{ open: openCat === c.key }" @click="toggleCat(c.key)">
                  <span class="dot" :style="{ background: color(i) }"></span>
                  <div class="cat-main">
                    <div class="line">
                      <span class="name">{{ c.name }}</span>
                      <b class="num amt">{{ money(c.total) }}</b>
                    </div>
                    <div class="share">
                      <span :style="{ width: c.share * 100 + '%', background: color(i) }"></span>
                    </div>
                    <div class="line sub">
                      <span>
                        {{ Math.round(c.share * 100) }}% · {{ c.count }}
                        {{ plural(c.count, "покупка", "покупки", "покупок") }} · ср. {{ money(c.total / c.count) }}
                      </span>
                      <span v-if="c.delta !== null" class="delta" :class="c.delta > 0 ? 'neg' : 'pos'">
                        {{ arrow(c.delta) }} {{ Math.abs(c.delta) }}%
                      </span>
                      <span v-else-if="c.prev === 0" class="delta new">новое</span>
                    </div>
                  </div>
                </button>

                <div v-if="openCat === c.key && catDetail" class="cat-detail">
                  <div class="chart tiny">
                    <Bar :data="catDetailData(i)" :options="tinyBarOptions" />
                  </div>
                  <div class="cd-facts">
                    <div>
                      <span>В среднем за месяц</span>
                      <b class="num">{{ catDetail.avg ? money(catDetail.avg) : "—" }}</b>
                    </div>
                    <div>
                      <span>Самая крупная</span>
                      <b class="num">{{ money(catDetail.max) }}</b>
                    </div>
                  </div>
                  <div class="cd-list">
                    <div v-for="op in catDetail.list.slice(0, catShowAll ? 999 : 8)" :key="op.id" class="cd-op">
                      <span class="cd-date">{{ shortDate(op._t) }}</span>
                      <span class="cd-name">{{ op.comment || "Без комментария" }}</span>
                      <b class="num">{{ money(op.amount) }}</b>
                    </div>
                  </div>
                  <button v-if="catDetail.list.length > 8" class="more" @click="catShowAll = !catShowAll">
                    {{ catShowAll ? "Свернуть" : `Ещё ${catDetail.list.length - 8}` }}
                  </button>
                </div>
              </div>
            </div>
            <button v-if="categories.length > CAT_LIMIT" class="more" @click="showAllCats = !showAllCats">
              {{ showAllCats ? "Свернуть" : `Ещё ${categories.length - CAT_LIMIT} ${plural(categories.length - CAT_LIMIT, "категория", "категории", "категорий")}` }}
              <Ic :name="showAllCats ? 'up' : 'down'" :size="15" />
            </button>
            <p class="foot-note">Проценты в плашках — изменение к тем же дням {{ prevLabelGen }}</p>
          </template>
        </section>

        <section v-if="sizes.rows.length" class="panel">
          <div class="card-head">
            <h3>Размер покупок</h3>
            <span class="card-note">{{ sizes.count }} {{ plural(sizes.count, "покупка", "покупки", "покупок") }}</span>
          </div>
          <div class="facts top-facts">
            <div>
              <span>Средний чек</span>
              <b class="num">{{ money(sizes.avg) }}</b>
            </div>
            <div>
              <span>Обычный чек</span>
              <b class="num">{{ money(sizes.median) }}</b>
              <small>медиана</small>
            </div>
            <div>
              <span>Покупок в день</span>
              <b class="num">{{ sizes.perDay.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) }}</b>
            </div>
          </div>
          <div class="rows">
            <div v-for="r in sizes.rows" :key="r.label" class="bucket">
              <div class="line">
                <span class="name">{{ r.label }}</span>
                <b class="num amt">{{ money(r.sum) }}</b>
              </div>
              <div class="bk-bars">
                <div class="bk-bar"><span :style="{ width: r.countShare * 100 + '%' }"></span></div>
                <div class="bk-bar sum"><span :style="{ width: r.share * 100 + '%' }"></span></div>
              </div>
              <div class="line sub">
                <span>{{ Math.round(r.countShare * 100) }}% покупок</span>
                <span>{{ Math.round(r.share * 100) }}% денег</span>
              </div>
            </div>
          </div>
          <p class="foot-note">Серая полоса — доля по количеству покупок, тёмная — по деньгам</p>
        </section>

        <section class="panel">
          <div class="card-head">
            <h3>Крупнейшие траты</h3>
            <span class="card-note" v-if="topShare > 0">{{ topShare }}% всех расходов</span>
          </div>
          <div v-if="!topExpenses.length" class="none">Расходов за период нет</div>
          <div v-else class="rows">
            <div v-for="(op, i) in topExpenses" :key="op.id" class="top">
              <span class="rank">{{ i + 1 }}</span>
              <div class="top-main">
                <span class="name">{{ op.comment || op.limitName || "Без категории" }}</span>
                <small>
                  {{ shortDate(op._t) }}<template v-if="op.comment"> · {{ op.limitName || "Без категории" }}</template>
                </small>
              </div>
              <b class="num amt">{{ money(op.amount) }}</b>
            </div>
          </div>
        </section>
      </template>

      <!-- ================= ПЛАН ================= -->
      <template v-else-if="section === 'plan'">
        <section class="panel">
          <div class="card-head">
            <h3>План расходов</h3>
            <span class="card-note" v-if="pace < 1">прошло {{ Math.round(pace * 100) }}% месяца</span>
          </div>

          <div v-if="!planRows.length" class="none">На этот месяц нет плана расходов</div>
          <template v-else>
            <div class="plan-sum">
              <div>
                <span>Потрачено</span>
                <b class="num">{{ money(planSum.spent) }}</b>
              </div>
              <div>
                <span>План</span>
                <b class="num">{{ money(planSum.amount) }}</b>
              </div>
              <div>
                <span>{{ planSum.amount - planSum.spent >= 0 ? "Осталось" : "Сверх" }}</span>
                <b class="num" :class="{ neg: planSum.amount - planSum.spent < 0 }">
                  {{ money(Math.abs(planSum.amount - planSum.spent)) }}
                </b>
              </div>
            </div>

            <div class="plan-stats">
              <span class="ps ok">{{ planStats.ok }} в графике</span>
              <span v-if="planStats.fast" class="ps fast">{{ planStats.fast }} быстрее графика</span>
              <span v-if="planStats.over" class="ps over">{{ planStats.over }} с перерасходом</span>
            </div>

            <div class="rows">
              <div v-for="p in planRows" :key="p.id" class="plan">
                <div class="line">
                  <span class="name">{{ p.name }}</span>
                  <span class="num amt">
                    <b>{{ money(p.totalSpent) }}</b>
                    <span class="of"> / {{ money(p.amount) }}</span>
                  </span>
                </div>
                <div class="pbar">
                  <span :class="p.status" :style="{ width: Math.min(100, p.ratio * 100) + '%' }"></span>
                  <i v-if="pace < 1" class="pace" :style="{ left: pace * 100 + '%' }"></i>
                </div>
                <div class="line sub">
                  <span class="status" :class="p.status">{{ p.statusText }}</span>
                  <span>{{ Math.round(p.ratio * 100) }}%</span>
                </div>
              </div>
            </div>
            <p v-if="pace < 1" class="foot-note">Чёрная риска — где по графику должна быть трата сегодня</p>
          </template>
        </section>

        <section v-if="unplanned.rows.length" class="panel">
          <div class="card-head">
            <h3>Вне плана</h3>
            <span class="card-note">{{ money(unplanned.total) }} · {{ Math.round(unplanned.share * 100) }}% расходов</span>
          </div>
          <div class="rows">
            <div v-for="r in unplanned.rows.slice(0, unplannedAll ? 999 : 6)" :key="r.key" class="top">
              <span class="rank"><Ic name="tag" :size="14" /></span>
              <div class="top-main">
                <span class="name">{{ r.name }}</span>
                <small>{{ r.count }} {{ plural(r.count, "покупка", "покупки", "покупок") }}</small>
              </div>
              <b class="num amt">{{ money(r.total) }}</b>
            </div>
          </div>
          <button v-if="unplanned.rows.length > 6" class="more" @click="unplannedAll = !unplannedAll">
            {{ unplannedAll ? "Свернуть" : `Ещё ${unplanned.rows.length - 6}` }}
            <Ic :name="unplannedAll ? 'up' : 'down'" :size="15" />
          </button>
          <p class="foot-note">Категории без суммы плана в этом месяце. Задайте им план на главной, чтобы держать под контролем.</p>
        </section>

        <section class="panel">
          <div class="card-head">
            <h3>План доходов</h3>
            <span class="card-note" v-if="incomePlan.rows.length">
              {{ Math.round(incomePlan.ratio * 100) }}% получено
            </span>
          </div>
          <div v-if="!incomePlan.rows.length" class="none">На этот месяц нет плана доходов</div>
          <template v-else>
            <div class="plan-sum">
              <div>
                <span>Получено</span>
                <b class="num pos">{{ money(incomePlan.got) }}</b>
              </div>
              <div>
                <span>План</span>
                <b class="num">{{ money(incomePlan.amount) }}</b>
              </div>
              <div>
                <span>Ожидается</span>
                <b class="num">{{ money(incomePlan.waiting) }}</b>
              </div>
            </div>
            <div class="rows">
              <div v-for="p in incomePlan.rows" :key="p.id" class="plan">
                <div class="line">
                  <span class="name">{{ p.name }}</span>
                  <span class="num amt">
                    <b>{{ money(p.totalSpent) }}</b>
                    <span class="of"> / {{ money(p.amount) }}</span>
                  </span>
                </div>
                <div class="pbar">
                  <span class="inc" :style="{ width: Math.min(100, p.ratio * 100) + '%' }"></span>
                </div>
                <div class="line sub">
                  <span class="status" :class="p.ratio >= 1 ? 'ok' : 'wait'">{{ p.statusText }}</span>
                  <span>{{ Math.round(p.ratio * 100) }}%</span>
                </div>
              </div>
            </div>
            <p v-if="incomePlan.unplanned > 0" class="foot-note">
              Ещё {{ money(incomePlan.unplanned) }} пришло из источников без плана
            </p>
          </template>
        </section>
      </template>

      <!-- ================= ДОХОДЫ ================= -->
      <template v-else-if="section === 'income'">
        <section class="panel">
          <div class="card-head">
            <h3>Откуда деньги</h3>
            <span class="card-note">{{ money(k.income + k.inflow) }}</span>
          </div>
          <div v-if="!sources.length" class="none">Доходов за период нет</div>
          <div v-else class="rows">
            <div v-for="s in sources" :key="s.key" class="cat static">
              <span class="dot" :style="{ background: s.inflow ? 'var(--info)' : 'var(--pos)' }"></span>
              <div class="cat-main">
                <div class="line">
                  <span class="name">{{ s.name }}</span>
                  <b class="num amt">{{ money(s.total) }}</b>
                </div>
                <div class="share">
                  <span :style="{ width: s.share * 100 + '%', background: s.inflow ? 'var(--info)' : 'var(--pos)' }"></span>
                </div>
                <div class="line sub">
                  <span>{{ Math.round(s.share * 100) }}% · {{ s.count }} {{ plural(s.count, "запись", "записи", "записей") }}</span>
                  <span v-if="s.inflow" class="delta new">не доход</span>
                  <span v-else-if="s.delta !== null" class="delta" :class="s.delta >= 0 ? 'pos' : 'neg'">
                    {{ arrow(s.delta) }} {{ Math.abs(s.delta) }}%
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="card-head">
            <h3>Норма сбережений</h3>
            <span class="card-note">% дохода в запасе</span>
          </div>
          <div class="chart short">
            <Bar :data="savingsData" :options="savingsOptions" />
          </div>
          <div class="facts">
            <div>
              <span>Этот месяц</span>
              <b class="num" :class="savingsNow === null ? '' : savingsNow >= 0 ? 'pos' : 'neg'">
                {{ savingsNow === null ? "—" : savingsNow + "%" }}
              </b>
            </div>
            <div>
              <span>В среднем</span>
              <b class="num">{{ savingsAvg === null ? "—" : savingsAvg + "%" }}</b>
              <small>за полные мес.</small>
            </div>
            <div>
              <span>Отложено всего</span>
              <b class="num" :class="savedTotal >= 0 ? 'pos' : 'neg'">{{ compactMoney(savedTotal) }}</b>
              <small>за {{ trend.length }} мес.</small>
            </div>
          </div>
        </section>

        <section v-if="incomeStats" class="panel">
          <div class="card-head">
            <h3>Стабильность дохода</h3>
            <span class="card-note">за {{ incomeStats.n }} полных мес.</span>
          </div>
          <div class="range-bar">
            <span class="rb-fill" :style="{ left: incomeStats.minPos + '%', right: 100 - incomeStats.maxPos + '%' }"></span>
            <i class="rb-avg" :style="{ left: incomeStats.avgPos + '%' }"></i>
            <i v-if="incomeStats.curPos !== null" class="rb-cur" :style="{ left: incomeStats.curPos + '%' }"></i>
          </div>
          <div class="facts">
            <div>
              <span>Минимум</span>
              <b class="num">{{ compactMoney(incomeStats.min) }}</b>
            </div>
            <div>
              <span>В среднем</span>
              <b class="num">{{ compactMoney(incomeStats.avg) }}</b>
            </div>
            <div>
              <span>Максимум</span>
              <b class="num">{{ compactMoney(incomeStats.max) }}</b>
            </div>
          </div>
          <p class="foot-note">
            Расходы в среднем съедают {{ incomeStats.burn }}% дохода.
            <template v-if="incomeStats.curPos !== null">Синяя точка — текущий месяц.</template>
          </p>
        </section>
      </template>

      <!-- ================= РИТМ ================= -->
      <template v-else-if="section === 'rhythm'">
        <section class="panel">
          <div class="card-head">
            <h3>По дням</h3>
            <div class="seg">
              <button :class="{ on: dailyMode === 'day' }" @click="dailyMode = 'day'">Каждый день</button>
              <button :class="{ on: dailyMode === 'cum' }" @click="dailyMode = 'cum'">Накопительно</button>
            </div>
          </div>

          <div v-if="k.expense === 0" class="none">Расходов за период нет</div>
          <template v-else>
            <div class="chart">
              <Bar v-if="dailyMode === 'day'" :data="dailyBarData" :options="dailyBarOptions" />
              <Line v-else :data="cumData" :options="cumOptions" />
            </div>
            <div v-if="dailyMode === 'cum'" class="legend">
              <span><i class="lg solid"></i>{{ monthName }}</span>
              <span><i class="lg dash"></i>{{ prevLabelCap }}</span>
            </div>
            <div class="facts">
              <div>
                <span>Пиковый день</span>
                <b class="num">{{ money(daily.maxSum) }}</b>
                <small>{{ daily.maxLabel }}</small>
              </div>
              <div>
                <span>Дней без трат</span>
                <b class="num">{{ daily.zeroDays }}</b>
                <small>из {{ elapsed }}</small>
              </div>
              <div>
                <span>Выходной</span>
                <b class="num">{{ money(daily.weekendAvg) }}</b>
                <small>в среднем</small>
              </div>
            </div>
          </template>
        </section>

        <section class="panel">
          <div class="card-head">
            <h3>Дни недели</h3>
            <span class="card-note">средний расход за день</span>
          </div>
          <div class="chart short">
            <Bar :data="weekdayData" :options="weekdayOptions" />
          </div>
          <p v-if="weekday.top" class="foot-note">
            Больше всего тратите {{ weekday.top }}, меньше всего — {{ weekday.low }}.
            Выходные против будней: {{ money(weekday.weekendAvg) }} и {{ money(weekday.workAvg) }} в день.
          </p>
        </section>

        <section v-if="hours.count" class="panel">
          <div class="card-head">
            <h3>Время суток</h3>
            <span class="card-note">когда совершаются покупки</span>
          </div>
          <div class="bands">
            <div v-for="b in hours.bands" :key="b.label" class="band" :class="{ peak: b.peak }">
              <span>{{ b.label }}</span>
              <small>{{ b.sub }}</small>
              <b class="num">{{ Math.round(b.share * 100) }}%</b>
              <small class="num">{{ compactMoney(b.sum) }}</small>
            </div>
          </div>
          <div class="chart short">
            <Bar :data="hoursData" :options="hoursOptions" />
          </div>
          <p class="foot-note">
            Чаще всего покупаете около {{ hours.peakHour }}:00. Проценты — доля денег, за
            {{ monthsLoaded }} мес.
          </p>
        </section>
      </template>

      <!-- ================= ПО МЕСЯЦАМ ================= -->
      <template v-else-if="section === 'months'">
        <section class="panel">
          <div class="card-head">
            <h3>Доходы и расходы</h3>
            <div class="seg">
              <button :class="{ on: monthsRange === 6 }" @click="monthsRange = 6">6 мес</button>
              <button :class="{ on: monthsRange === 12 }" @click="monthsRange = 12">12 мес</button>
            </div>
          </div>
          <div class="chart">
            <Bar :data="trendData" :options="trendOptions" />
          </div>
          <div class="legend">
            <span><i class="lg box" style="background: var(--pos)"></i>Доходы</span>
            <span><i class="lg box" style="background: var(--neg)"></i>Расходы</span>
          </div>
          <div class="table">
            <div class="tr th">
              <span>Месяц</span>
              <span>Доходы</span>
              <span>Расходы</span>
              <span>Итог</span>
            </div>
            <div v-for="m in trend" :key="m.key" class="tr" :class="{ cur: m.current }">
              <span>{{ m.label }}<small v-if="m.partial"> · по {{ endDay }}</small></span>
              <span class="num">{{ whole(m.income) }}</span>
              <span class="num">{{ whole(m.expense) }}</span>
              <span class="num" :class="m.income - m.expense >= 0 ? 'pos' : 'neg'">
                {{ m.income - m.expense > 0 ? "+" : "" }}{{ whole(m.income - m.expense) }}
              </span>
            </div>
          </div>
          <p v-if="trendAvg > 0" class="foot-note">
            В среднем за полный месяц уходит {{ money(trendAvg) }}
          </p>
        </section>

        <section v-if="catTrend.cats.length" class="panel">
          <div class="card-head">
            <h3>Категории по месяцам</h3>
            <span class="card-note">топ-{{ catTrend.cats.length }}</span>
          </div>
          <div class="chart">
            <Bar :data="catTrendData" :options="stackOptions" />
          </div>
          <div class="mini-legend">
            <span v-for="(c, i) in catTrend.cats" :key="c.key">
              <i :style="{ background: color(i) }"></i>{{ c.name }}
            </span>
            <span><i style="background: #c9c7bf"></i>Прочее</span>
          </div>
          <div class="table cmp">
            <div class="tr th">
              <span>Категория</span>
              <span>В среднем</span>
              <span>{{ monthName }}</span>
            </div>
            <div v-for="c in catTrend.cats" :key="c.key" class="tr">
              <span class="ellipsis">{{ c.name }}</span>
              <span class="num">{{ whole(c.avg) }}</span>
              <span class="num" :class="c.hot ? 'neg' : ''">{{ whole(c.now) }}</span>
            </div>
          </div>
          <p class="foot-note">
            Среднее — по полным месяцам. Красным — где в этом месяце уже потрачено больше, чем обычно
            <template v-if="pace < 1"> к этому дню</template>.
          </p>
        </section>
      </template>

      <!-- ================= КАПИТАЛ ================= -->
      <template v-else-if="section === 'capital'">
        <div v-if="capLoading && !capital" class="panel an-empty">Загрузка…</div>
        <div v-else-if="!capital" class="panel an-empty">Не удалось загрузить данные</div>
        <template v-else>
          <div class="worth">
            <span>Чистые активы</span>
            <b class="num">{{ money(capital.now.net) }}</b>
            <small v-if="capital.change !== null" :class="capital.change >= 0 ? 'up' : 'down'">
              {{ capital.change >= 0 ? "+" : "−" }}{{ money(Math.abs(capital.change)) }} за месяц
            </small>
            <div class="worth-split">
              <div>
                <span>На счетах</span>
                <b class="num">{{ money(capital.now.balances) }}</b>
              </div>
              <div>
                <span>Мне должны</span>
                <b class="num">{{ capital.now.lent > 0 ? "+" : "" }}{{ money(capital.now.lent) }}</b>
              </div>
              <div>
                <span>Я должен</span>
                <b class="num">{{ capital.now.borrowed > 0 ? "−" : "" }}{{ money(capital.now.borrowed) }}</b>
              </div>
            </div>
          </div>

          <section v-if="capital.points.length > 1" class="panel">
            <div class="card-head">
              <h3>Как менялся капитал</h3>
              <span class="card-note">на конец месяца</span>
            </div>
            <div class="chart short">
              <Line :data="worthData" :options="worthOptions" />
            </div>
            <div class="legend">
              <span><i class="lg solid ink"></i>Чистые активы</span>
              <span><i class="lg dash"></i>На счетах</span>
            </div>
          </section>

          <section class="panel">
            <div class="card-head">
              <h3>Счета</h3>
              <span class="card-note">изменение за месяц</span>
            </div>
            <div class="rows">
              <div v-for="a in capital.accounts" :key="a.id" class="acc">
                <span class="acc-dot" :style="{ background: `linear-gradient(135deg, ${a.theme[0]}, ${a.theme[1]})` }"></span>
                <div class="cat-main">
                  <div class="line">
                    <span class="name">{{ a.name }}</span>
                    <b class="num amt">{{ money(a.balance) }}</b>
                  </div>
                  <div class="share">
                    <span :style="{ width: Math.max(0, a.share) * 100 + '%', background: a.theme[0] }"></span>
                  </div>
                  <div class="line sub">
                    <span>{{ Math.round(Math.max(0, a.share) * 100) }}% денег</span>
                    <span class="num" :class="a.diff > 0 ? 'pos' : a.diff < 0 ? 'neg' : ''">
                      {{ a.diff > 0 ? "+" : a.diff < 0 ? "−" : "" }}{{ money(Math.abs(a.diff)) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section v-if="capital.people.length" class="panel">
            <div class="card-head">
              <h3>Открытые долги</h3>
              <span class="card-note">{{ capital.people.length }} {{ plural(capital.people.length, "человек", "человека", "человек") }}</span>
            </div>
            <div class="rows">
              <div v-for="p in capital.people" :key="p.key" class="top">
                <span class="rank av">{{ p.name.slice(0, 1).toUpperCase() }}</span>
                <div class="top-main">
                  <span class="name">{{ p.name }}</span>
                  <small>
                    {{ p.count }} {{ plural(p.count, "долг", "долга", "долгов") }}
                    <template v-if="p.oldest"> · с {{ shortDate(p.oldest) }}</template>
                  </small>
                </div>
                <b class="num amt" :class="p.net >= 0 ? 'pos' : 'neg'">
                  {{ p.net >= 0 ? "+" : "−" }}{{ money(Math.abs(p.net)) }}
                </b>
              </div>
            </div>
            <p class="foot-note">Плюс — должны вам, минус — должны вы</p>
          </section>
        </template>
      </template>

      <button class="next" @click="choose(nextSection.key, true)">
        <span>
          <small>Следующий раздел</small>
          <b>{{ nextSection.title }}</b>
        </span>
        <Ic name="chevronRight" :size="18" />
      </button>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
} from "chart.js";
import { Doughnut, Bar, Line } from "vue-chartjs";
import { getLimits, getOperations, getTransfers, getAccounts, getDebts } from "../api";
import { formatMonthYear, formatMonthYearShort, msToMMyyyy, accountTheme } from "../utils";
import Ic from "./Ic.vue";

ChartJS.register(
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
);
ChartJS.defaults.font.family = '"Manrope", system-ui, sans-serif';
ChartJS.defaults.font.size = 11;
ChartJS.defaults.color = "#5c5e66";

const INK = "#111216";
const POS = "#13703f";
const NEG = "#c42b1c";
const GRID = "#ecebe6";
const REST = "#c9c7bf";

const props = defineProps({ startDate: Number, endDate: Number });

// ---------- Разделы ----------

const SECTIONS = [
  { key: "overview", title: "Обзор", desc: "Главные цифры и выводы", icon: "bulb" },
  { key: "expense", title: "Расходы", desc: "Категории, размер покупок, крупные траты", icon: "arrowUp" },
  { key: "plan", title: "Выполнение плана", desc: "План расходов, траты вне плана, план доходов", icon: "target" },
  { key: "income", title: "Доходы", desc: "Источники, норма сбережений, стабильность", icon: "arrowDown" },
  { key: "rhythm", title: "Ритм трат", desc: "По дням, дням недели и времени суток", icon: "clock" },
  { key: "months", title: "По месяцам", desc: "Динамика и категории за 6–12 месяцев", icon: "calendar" },
  { key: "capital", title: "Капитал", desc: "Счета, долги и чистые активы", icon: "wallet" },
];
const savedSection = localStorage.getItem("an.section");
const section = ref(SECTIONS.some((s) => s.key === savedSection) ? savedSection : "overview");
const pickerOpen = ref(false);
const pickerEl = ref(null);
const curSection = computed(() => SECTIONS.find((s) => s.key === section.value));
const nextSection = computed(() => {
  const i = SECTIONS.findIndex((s) => s.key === section.value);
  return SECTIONS[(i + 1) % SECTIONS.length];
});
function choose(key, scroll = false) {
  pickerOpen.value = false;
  const changed = section.value !== key;
  section.value = key;
  localStorage.setItem("an.section", key);
  if (changed || scroll) {
    const el = pickerEl.value;
    if (el && el.getBoundingClientRect().top < 0) {
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 8, behavior: "smooth" });
    }
  }
}

// ---------- Период ----------

const monthStart = computed(() => new Date(props.startDate));
const Y = computed(() => monthStart.value.getFullYear());
const M = computed(() => monthStart.value.getMonth());
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const daysInMonth = computed(() => daysIn(Y.value, M.value));
const endDay = computed(() => new Date(props.endDate).getDate());
const periodEnd = computed(() => new Date(Y.value, M.value, endDay.value + 1).getTime());

// Сравнение с теми же днями прошлого месяца
const prevStart = computed(() => new Date(Y.value, M.value - 1, 1).getTime());
const prevDays = computed(() => daysIn(Y.value, M.value - 1));
const prevEnd = computed(
  () => new Date(Y.value, M.value - 1, Math.min(endDay.value, prevDays.value) + 1).getTime(),
);
const prevMonthEnd = computed(() => new Date(Y.value, M.value, 1).getTime());

// Месяц ещё идёт: считаем только прошедшие дни
const inProgress = computed(() => {
  const now = Date.now();
  return now >= props.startDate && now < periodEnd.value;
});
const elapsed = computed(() => (inProgress.value ? new Date().getDate() : endDay.value));
const pace = computed(() => Math.min(1, elapsed.value / daysInMonth.value));

const monthName = computed(() => formatMonthYear(msToMMyyyy(props.startDate)).split(" ")[0]);
const PREV_DAT = ["декабрю", "январю", "февралю", "марту", "апрелю", "маю", "июню", "июлю", "августу", "сентябрю", "октябрю", "ноябрю"];
const PREV_GEN = ["декабря", "января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября"];
const PREV_NOM = ["Декабрь", "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь"];
const prevLabel = computed(() => PREV_DAT[M.value]);
const prevLabelGen = computed(() => PREV_GEN[M.value]);
const prevLabelCap = computed(() => PREV_NOM[M.value]);

// Последние n месяцев, текущий — по конец периода
function monthsBack(n) {
  const res = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = new Date(Y.value, M.value - i, 1).getTime();
    const current = i === 0;
    const b = current ? periodEnd.value : new Date(Y.value, M.value - i + 1, 1).getTime();
    const label = formatMonthYearShort(msToMMyyyy(a));
    res.push({ a, b, current, label, short: label.split(" ")[0] });
  }
  return res;
}

// ---------- Данные ----------

const LOAD_MONTHS = 12;
// +5ч — компенсация сдвига часового пояса при toISOString(), чтобы не съехать на соседний день
const fmt = (ms) => new Date(ms + 5 * 60 * 60 * 1000).toISOString().split("T")[0];
// "YYYY-MM-DD HH:mm" Safari не разбирает без "T"
const parseDate = (s) => new Date(String(s).replace(" ", "T"));

const loading = ref(true);
const limitsAll = ref([]);
const limits = computed(() => limitsAll.value.filter((x) => (x.kind || "expense") === "expense"));
const ops = ref([]);
const rangeStart = computed(() => new Date(Y.value, M.value - (LOAD_MONTHS - 1), 1).getTime());

let reqId = 0;
async function load() {
  const id = ++reqId;
  loading.value = true;
  try {
    const [l, o, tr] = await Promise.all([
      getLimits(fmt(props.startDate), fmt(props.endDate)),
      getOperations(fmt(rangeStart.value), fmt(props.endDate)),
      getTransfers(fmt(rangeStart.value), fmt(props.endDate)),
    ]);
    if (id !== reqId) return;
    limitsAll.value = l;
    // комиссии за переводы — отдельная «категория» расходов
    const fees = tr
      .filter((t) => t.fee > 0)
      .map((t) => ({
        id: "fee-" + t.id,
        type: "expense",
        amount: t.fee,
        date: t.date,
        categoryId: "fee",
        limitName: "Комиссии за переводы",
        comment: t.comment,
        isFee: true,
      }));
    ops.value = [...o, ...fees].map((op) => ({ ...op, _t: parseDate(op.date).getTime() }));
  } finally {
    if (id === reqId) loading.value = false;
  }
}
watch(() => [props.startDate, props.endDate], load, { immediate: true });

const inRange = (a, b) => (op) => op._t >= a && op._t < b;
const cur = computed(() => ops.value.filter(inRange(props.startDate, periodEnd.value)));
const prev = computed(() => ops.value.filter(inRange(prevStart.value, prevEnd.value)));
const sum = (list, type) => list.reduce((s, op) => (op.type === type ? s + op.amount : s), 0);
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const catKey = (op) => op.categoryId ?? "none:" + (op.limitName || "");

// Сколько месяцев реально есть в данных (с первой записи)
const monthsLoaded = computed(() => {
  const first = ops.value.reduce((m, op) => Math.min(m, op._t), Infinity);
  if (first === Infinity) return 1;
  const d = new Date(first);
  return (Y.value - d.getFullYear()) * 12 + (M.value - d.getMonth()) + 1;
});

// ---------- Ключевые цифры ----------

const k = computed(() => {
  const expense = sum(cur.value, "expense");
  const income = sum(cur.value, "income");
  const inflow = sum(cur.value, "inflow");
  const perDay = elapsed.value > 0 ? expense / elapsed.value : 0;
  const prevFull = sum(ops.value.filter(inRange(prevStart.value, prevMonthEnd.value)), "expense");
  return {
    expense,
    income,
    inflow,
    perDay,
    saved: income - expense,
    expenseCount: cur.value.filter((o) => o.type === "expense").length,
    expenseDelta: pct(expense, sum(prev.value, "expense")),
    incomeDelta: pct(income, sum(prev.value, "income")),
    forecast:
      inProgress.value && endDay.value === daysInMonth.value && elapsed.value < daysInMonth.value
        ? perDay * daysInMonth.value
        : null,
    prevFull,
  };
});

// ---------- Категории ----------

const PALETTE = ["#2457c5", "#13703f", "#d97706", "#c42b1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#9a3412", "#475569"];
const color = (i) => PALETTE[i % PALETTE.length];

function groupExpenses(list) {
  const map = new Map();
  for (const op of list) {
    if (op.type !== "expense") continue;
    // группируем по категории из справочника, а не по названию
    const key = catKey(op);
    const r = map.get(key) || { key, name: op.limitName || "Без категории", total: 0, count: 0 };
    r.total += op.amount;
    r.count++;
    map.set(key, r);
  }
  return map;
}

const categories = computed(() => {
  const now = groupExpenses(cur.value);
  const before = groupExpenses(prev.value);
  const total = k.value.expense || 1;
  return [...now.values()]
    .map((c) => {
      const p = before.get(c.key)?.total || 0;
      return { ...c, share: c.total / total, prev: p, delta: pct(c.total, p) };
    })
    .sort((a, b) => b.total - a.total);
});

const CAT_LIMIT = 6;
const showAllCats = ref(false);
const shownCategories = computed(() =>
  showAllCats.value ? categories.value : categories.value.slice(0, CAT_LIMIT),
);

const donutData = computed(() => ({
  labels: categories.value.map((c) => c.name),
  datasets: [
    {
      data: categories.value.map((c) => c.total),
      backgroundColor: categories.value.map((_, i) => color(i)),
      borderColor: "#fff",
      borderWidth: 2,
      hoverOffset: 6,
    },
  ],
}));

const donutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: "68%",
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.label}: ${money(c.raw)}` } },
  },
};

// Раскрытая категория: история за полгода и список покупок
const openCat = ref(null);
const catShowAll = ref(false);
function toggleCat(key) {
  openCat.value = openCat.value === key ? null : key;
  catShowAll.value = false;
}
const catDetail = computed(() => {
  const key = openCat.value;
  if (key === null) return null;
  const months = monthsBack(6);
  const series = months.map((m) =>
    ops.value
      .filter((op) => op.type === "expense" && op._t >= m.a && op._t < m.b && catKey(op) === key)
      .reduce((s, o) => s + o.amount, 0),
  );
  const list = cur.value.filter((op) => op.type === "expense" && catKey(op) === key).sort((a, b) => b._t - a._t);
  const full = series.slice(0, -1).filter((v) => v > 0);
  return {
    labels: months.map((m) => m.short),
    series,
    list,
    max: list.reduce((m, o) => Math.max(m, o.amount), 0),
    avg: full.length ? full.reduce((s, v) => s + v, 0) / full.length : 0,
  };
});
const catDetailData = (i) => ({
  labels: catDetail.value.labels,
  datasets: [
    {
      data: catDetail.value.series,
      backgroundColor: catDetail.value.series.map((_, j, arr) => (j === arr.length - 1 ? color(i) : REST)),
      borderRadius: 4,
      maxBarThickness: 22,
    },
  ],
});
const tinyBarOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false } },
    y: { display: false, beginAtZero: true },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${money(c.raw)}` } },
  },
};

// ---------- Размер покупок ----------

const BUCKETS = [
  [0, 1000, "До 1 000 ₸"],
  [1000, 5000, "1 000 – 5 000 ₸"],
  [5000, 20000, "5 000 – 20 000 ₸"],
  [20000, 100000, "20 000 – 100 000 ₸"],
  [100000, Infinity, "От 100 000 ₸"],
];
const sizes = computed(() => {
  const list = cur.value.filter((o) => o.type === "expense" && !o.isFee);
  const total = list.reduce((s, o) => s + o.amount, 0) || 1;
  const n = list.length || 1;
  const rows = BUCKETS.map(([a, b, label]) => {
    const l = list.filter((o) => o.amount >= a && o.amount < b);
    const s = l.reduce((x, o) => x + o.amount, 0);
    return { label, count: l.length, sum: s, share: s / total, countShare: l.length / n };
  }).filter((r) => r.count);
  const sorted = list.map((o) => o.amount).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = !sorted.length ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    rows,
    count: list.length,
    avg: list.length ? total / list.length : 0,
    median,
    perDay: elapsed.value ? list.length / elapsed.value : 0,
  };
});

// ---------- План ----------

const planRows = computed(() =>
  limits.value
    .filter((l) => l.amount > 1)
    .map((l) => {
      const ratio = l.totalSpent / l.amount;
      let status = "ok";
      let statusText = "В рамках графика";
      if (ratio > 1) {
        status = "over";
        statusText = `Перерасход ${money(l.totalSpent - l.amount)}`;
      } else if (pace.value < 1 && ratio > pace.value + 0.1) {
        status = "fast";
        statusText = `Быстрее графика · осталось ${money(l.amount - l.totalSpent)}`;
      } else if (ratio === 1) {
        statusText = "Ровно по плану";
      } else {
        statusText = `Осталось ${money(l.amount - l.totalSpent)}`;
      }
      return { ...l, ratio, status, statusText };
    })
    .sort((a, b) => b.ratio - a.ratio),
);

const planSum = computed(() =>
  planRows.value.reduce(
    (s, p) => ({ amount: s.amount + p.amount, spent: s.spent + Math.min(p.totalSpent, p.amount) }),
    { amount: 0, spent: 0 },
  ),
);
const planStats = computed(() => {
  const r = { ok: 0, fast: 0, over: 0 };
  for (const p of planRows.value) r[p.status]++;
  return r;
});

const unplannedAll = ref(false);
// Траты в категориях, у которых в этом месяце нет суммы плана
const unplanned = computed(() => {
  const planned = new Set(limits.value.filter((l) => l.amount > 1).map((l) => l.id));
  const list = cur.value.filter((o) => o.type === "expense" && !planned.has(o.limitId));
  const rows = [...groupExpenses(list).values()].sort((a, b) => b.total - a.total);
  const total = rows.reduce((s, r) => s + r.total, 0);
  return { rows, total, share: total / (k.value.expense || 1) };
});

const incomePlan = computed(() => {
  const inc = limitsAll.value.filter((l) => l.kind === "income" && l.amount > 1);
  const rows = inc
    .map((l) => {
      const ratio = l.totalSpent / l.amount;
      const statusText =
        ratio > 1
          ? `Сверх плана +${money(l.totalSpent - l.amount)}`
          : ratio >= 1
            ? "Получено полностью"
            : l.totalSpent > 0
              ? `Ожидается ещё ${money(l.amount - l.totalSpent)}`
              : "Ещё не поступало";
      return { ...l, ratio, statusText };
    })
    .sort((a, b) => a.ratio - b.ratio);
  const amount = rows.reduce((s, r) => s + r.amount, 0);
  const got = rows.reduce((s, r) => s + r.totalSpent, 0);
  const waiting = rows.reduce((s, r) => s + Math.max(0, r.amount - r.totalSpent), 0);
  const plannedCats = new Set(inc.map((l) => l.categoryId));
  const unplannedSum = cur.value
    .filter((o) => o.type === "income" && !plannedCats.has(o.categoryId))
    .reduce((s, o) => s + o.amount, 0);
  return { rows, amount, got, waiting, ratio: amount ? Math.min(got, amount) / amount : 0, unplanned: unplannedSum };
});

// ---------- По дням ----------

const dailyMode = ref("day");

// list уже отфильтрован по месяцу
function dailyOf(list, days) {
  const arr = new Array(days).fill(0);
  for (const op of list) {
    if (op.type !== "expense") continue;
    const day = new Date(op._t).getDate();
    if (day >= 1 && day <= days) arr[day - 1] += op.amount;
  }
  return arr;
}

const dailySums = computed(() => dailyOf(cur.value, daysInMonth.value));
const prevDaily = computed(() =>
  dailyOf(ops.value.filter(inRange(prevStart.value, prevMonthEnd.value)), prevDays.value),
);
const isWeekend = (i) => {
  const wd = new Date(Y.value, M.value, i + 1).getDay();
  return wd === 0 || wd === 6;
};
const dayLabels = computed(() => dailySums.value.map((_, i) => String(i + 1)));

const daily = computed(() => {
  const days = dailySums.value.slice(0, elapsed.value);
  let maxI = 0;
  days.forEach((v, i) => v > days[maxI] && (maxI = i));
  let wSum = 0;
  let wCnt = 0;
  days.forEach((v, i) => {
    if (isWeekend(i)) {
      wSum += v;
      wCnt++;
    }
  });
  return {
    maxSum: days[maxI] || 0,
    maxLabel: shortDate(new Date(Y.value, M.value, maxI + 1).getTime()),
    zeroDays: days.filter((v) => v === 0).length,
    weekendAvg: wCnt ? wSum / wCnt : 0,
  };
});

const dailyBarData = computed(() => ({
  labels: dayLabels.value,
  datasets: [
    {
      data: dailySums.value,
      backgroundColor: dailySums.value.map((_, i) => (isWeekend(i) ? "#e0796d" : NEG)),
      borderRadius: 3,
      maxBarThickness: 14,
    },
  ],
}));

const axisMoney = (v) => compact(v);
const tooltipTitle = (items) =>
  items.length ? shortDate(new Date(Y.value, M.value, Number(items[0].label)).getTime()) : "";

const dailyBarOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { title: tooltipTitle, label: (c) => ` ${money(c.raw)}` } },
  },
};

const cumulative = (arr, limit) => {
  let s = 0;
  return arr.map((v, i) => (i < limit ? (s += v) : null));
};

const cumData = computed(() => {
  const len = daysInMonth.value;
  const prevCum = cumulative(prevDaily.value, prevDays.value);
  return {
    labels: dayLabels.value,
    datasets: [
      {
        label: monthName.value,
        data: cumulative(dailySums.value, elapsed.value),
        borderColor: NEG,
        backgroundColor: "rgba(196, 43, 28, 0.10)",
        fill: true,
        cubicInterpolationMode: "monotone",
        pointRadius: 0,
        borderWidth: 2.5,
      },
      {
        label: prevLabelCap.value,
        data: Array.from({ length: len }, (_, i) => prevCum[i] ?? null),
        borderColor: "#8a8c93",
        borderDash: [5, 4],
        fill: false,
        cubicInterpolationMode: "monotone",
        pointRadius: 0,
        borderWidth: 1.5,
      },
    ],
  };
});

const cumOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      filter: (item) => item.raw !== null,
      callbacks: {
        title: (items) => (items.length ? `${items[0].label} число` : ""),
        label: (c) => ` ${c.dataset.label}: ${money(c.raw)}`,
      },
    },
  },
};

// ---------- По месяцам ----------

const monthsRange = ref(Number(localStorage.getItem("an.monthsRange")) === 12 ? 12 : 6);
watch(monthsRange, (v) => localStorage.setItem("an.monthsRange", String(v)));

const trend = computed(() => {
  const res = [];
  for (const m of monthsBack(monthsRange.value)) {
    const list = ops.value.filter(inRange(m.a, m.b));
    if (!res.length && !m.current && !list.length) continue; // пустые месяцы в начале не показываем
    res.push({
      key: m.a,
      a: m.a,
      b: m.b,
      label: m.label,
      income: sum(list, "income"),
      expense: sum(list, "expense"),
      current: m.current,
      partial: m.current && endDay.value < daysInMonth.value,
    });
  }
  return res;
});

// Средний расход за полные месяцы, где были записи
const trendAvg = computed(() => {
  const full = trend.value.filter((m) => !m.current && m.expense > 0);
  return full.length ? full.reduce((s, m) => s + m.expense, 0) / full.length : 0;
});

const trendData = computed(() => ({
  labels: trend.value.map((m) => m.label.split(" ")[0]),
  datasets: [
    { label: "Доходы", data: trend.value.map((m) => m.income), backgroundColor: POS, borderRadius: 4, maxBarThickness: 18 },
    { label: "Расходы", data: trend.value.map((m) => m.expense), backgroundColor: NEG, borderRadius: 4, maxBarThickness: 18 },
  ],
}));

const trendOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { grid: { display: false } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } },
  },
};

// Топ категорий по месяцам
const catTrend = computed(() => {
  const months = trend.value;
  if (!months.length) return { cats: [], months };
  const from = months[0].a;
  const all = groupExpenses(ops.value.filter(inRange(from, periodEnd.value)));
  const top = [...all.values()].sort((a, b) => b.total - a.total).slice(0, 5);
  const cats = top.map((c) => {
    const series = months.map((m) =>
      ops.value
        .filter((op) => op.type === "expense" && op._t >= m.a && op._t < m.b && catKey(op) === c.key)
        .reduce((s, o) => s + o.amount, 0),
    );
    const full = series.slice(0, -1).filter((v) => v > 0);
    const avg = full.length ? full.reduce((s, v) => s + v, 0) / full.length : 0;
    const now = series[series.length - 1];
    // в идущем месяце сравниваем с тем, сколько обычно уходит к этому дню
    return { ...c, series, avg, now, hot: avg > 0 && now > avg * pace.value * 1.1 };
  });
  const rest = months.map((m, i) => Math.max(0, m.expense - cats.reduce((s, c) => s + c.series[i], 0)));
  return { cats, rest, months };
});

const catTrendData = computed(() => ({
  labels: catTrend.value.months.map((m) => m.label.split(" ")[0]),
  datasets: [
    ...catTrend.value.cats.map((c, i) => ({
      label: c.name,
      data: c.series,
      backgroundColor: color(i),
      maxBarThickness: 22,
    })),
    { label: "Прочее", data: catTrend.value.rest, backgroundColor: REST, maxBarThickness: 22, borderRadius: 4 },
  ],
}));

const stackOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { stacked: true, grid: { display: false } },
    y: { stacked: true, grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      filter: (item) => item.raw > 0,
      itemSort: (a, b) => b.raw - a.raw,
      callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` },
    },
  },
};

// ---------- Дни недели ----------

const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const WD_ACC = ["по понедельникам", "по вторникам", "по средам", "по четвергам", "по пятницам", "по субботам", "по воскресеньям"];

// Расходы до конца периода (для статистики по дням недели и часам)
const pastExpenses = computed(() => ops.value.filter((op) => op.type === "expense" && op._t < periodEnd.value));

const weekday = computed(() => {
  const sums = new Array(7).fill(0);
  const counts = new Array(7).fill(0);
  const stop = Math.min(periodEnd.value, new Date(new Date().setHours(24, 0, 0, 0)).getTime());
  // сколько раз встречался каждый день недели в диапазоне
  // считаем с первой записи, чтобы пустые месяцы не занижали среднее
  const first = ops.value.reduce((m, op) => Math.min(m, op._t), Infinity);
  const from = new Date(Math.max(rangeStart.value, first === Infinity ? rangeStart.value : first));
  from.setHours(0, 0, 0, 0);
  for (let t = from; t.getTime() < stop; t.setDate(t.getDate() + 1)) {
    counts[(t.getDay() + 6) % 7]++;
  }
  for (const op of pastExpenses.value) sums[(new Date(op._t).getDay() + 6) % 7] += op.amount;
  const avg = sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
  const max = Math.max(...avg);
  const min = Math.min(...avg);
  const part = (from, to) => {
    const s = sums.slice(from, to).reduce((a, b) => a + b, 0);
    const c = counts.slice(from, to).reduce((a, b) => a + b, 0);
    return c ? s / c : 0;
  };
  return {
    avg,
    top: max > 0 ? WD_ACC[avg.indexOf(max)] : null,
    low: WD_ACC[avg.indexOf(min)],
    maxI: avg.indexOf(max),
    workAvg: part(0, 5),
    weekendAvg: part(5, 7),
  };
});

const weekdayData = computed(() => ({
  labels: WD,
  datasets: [
    {
      data: weekday.value.avg,
      backgroundColor: weekday.value.avg.map((_, i) => (i === weekday.value.maxI ? INK : REST)),
      borderRadius: 6,
      maxBarThickness: 28,
    },
  ],
}));

const weekdayOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 4 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` в среднем ${money(c.raw)}` } },
  },
};

// ---------- Время суток ----------

const hours = computed(() => {
  const sums = new Array(24).fill(0);
  const counts = new Array(24).fill(0);
  for (const op of pastExpenses.value) {
    if (op.isFee) continue;
    const h = new Date(op._t).getHours();
    sums[h] += op.amount;
    counts[h]++;
  }
  const total = sums.reduce((a, b) => a + b, 0) || 1;
  const bands = [
    { label: "Ночь", sub: "0–6", from: 0, to: 6 },
    { label: "Утро", sub: "6–12", from: 6, to: 12 },
    { label: "День", sub: "12–18", from: 12, to: 18 },
    { label: "Вечер", sub: "18–24", from: 18, to: 24 },
  ].map((b) => {
    const s = sums.slice(b.from, b.to).reduce((a, x) => a + x, 0);
    return { ...b, sum: s, share: s / total };
  });
  const peakShare = Math.max(...bands.map((b) => b.share));
  bands.forEach((b) => (b.peak = b.share === peakShare));
  const maxCount = Math.max(...counts);
  return {
    sums,
    counts,
    bands,
    count: counts.reduce((a, b) => a + b, 0),
    peakHour: counts.indexOf(maxCount),
  };
});

const hoursData = computed(() => ({
  labels: Array.from({ length: 24 }, (_, i) => String(i)),
  datasets: [
    {
      data: hours.value.counts,
      backgroundColor: hours.value.counts.map((_, i) => (i === hours.value.peakHour ? INK : REST)),
      borderRadius: 3,
      maxBarThickness: 12,
    },
  ],
}));

const hoursOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0, callback: (_, i) => (i % 3 === 0 ? i : "") } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { maxTicksLimit: 4, precision: 0 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        title: (items) => (items.length ? `${items[0].label}:00 – ${items[0].label}:59` : ""),
        label: (c) =>
          ` ${c.raw} ${plural(c.raw, "покупка", "покупки", "покупок")} · ${money(hours.value.sums[c.dataIndex])}`,
      },
    },
  },
};

// ---------- Крупные траты ----------

const topExpenses = computed(() =>
  cur.value
    .filter((op) => op.type === "expense")
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10),
);
const topShare = computed(() => {
  if (!k.value.expense) return 0;
  return Math.round((topExpenses.value.reduce((s, o) => s + o.amount, 0) / k.value.expense) * 100);
});

// ---------- Доходы ----------

function groupSources(list) {
  const map = new Map();
  for (const op of list) {
    if (op.type !== "income" && op.type !== "inflow") continue;
    const inflow = op.type === "inflow";
    const name = op.category || (inflow ? "Поступление" : "Без источника");
    const key = inflow ? "i:" + name : "d:" + (op.categoryId ?? name);
    const r = map.get(key) || { key, name, inflow, total: 0, count: 0 };
    r.total += op.amount;
    r.count++;
    map.set(key, r);
  }
  return map;
}

const sources = computed(() => {
  const before = groupSources(prev.value);
  const total = k.value.income + k.value.inflow || 1;
  return [...groupSources(cur.value).values()]
    .map((r) => ({ ...r, share: r.total / total, delta: pct(r.total, before.get(r.key)?.total || 0) }))
    .sort((a, b) => b.total - a.total);
});

const rateOf = (m) => (m.income > 0 ? Math.round(((m.income - m.expense) / m.income) * 100) : null);
const savingsNow = computed(() => rateOf({ income: k.value.income, expense: k.value.expense }));
const savingsAvg = computed(() => {
  const full = trend.value.filter((m) => !m.current && m.income > 0);
  if (!full.length) return null;
  const inc = full.reduce((s, m) => s + m.income, 0);
  const exp = full.reduce((s, m) => s + m.expense, 0);
  return Math.round(((inc - exp) / inc) * 100);
});
const savedTotal = computed(() => trend.value.reduce((s, m) => s + m.income - m.expense, 0));

const savingsData = computed(() => {
  const rates = trend.value.map((m) => rateOf(m));
  return {
    labels: trend.value.map((m) => m.label.split(" ")[0]),
    datasets: [
      {
        data: rates.map((r) => (r === null ? 0 : Math.max(-100, r))),
        backgroundColor: rates.map((r) => (r === null ? REST : r >= 0 ? POS : NEG)),
        borderRadius: 4,
        maxBarThickness: 22,
      },
    ],
  };
});

const savingsOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false } },
    y: {
      grid: { color: GRID },
      border: { display: false },
      ticks: { callback: (v) => v + "%", maxTicksLimit: 5 },
    },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.raw}% дохода осталось` } },
  },
};

const incomeStats = computed(() => {
  const full = trend.value.filter((m) => !m.current && m.income > 0);
  if (full.length < 2) return null;
  const vals = full.map((m) => m.income);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const curInc = k.value.income;
  const lo = Math.min(min, curInc || min);
  const hi = Math.max(max, curInc);
  const pos = (v) => (hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50);
  const exp = full.reduce((s, m) => s + m.expense, 0);
  return {
    n: full.length,
    min,
    max,
    avg,
    minPos: pos(min),
    maxPos: pos(max),
    avgPos: pos(avg),
    curPos: curInc > 0 ? pos(curInc) : null,
    burn: Math.round((exp / vals.reduce((a, b) => a + b, 0)) * 100),
  };
});

// ---------- Выводы ----------

const insights = computed(() => {
  const res = [];
  const exp = k.value.expense;

  if (k.value.forecast !== null && trendAvg.value > 0) {
    const d = pct(k.value.forecast, trendAvg.value);
    if (Math.abs(d) >= 5) {
      res.push({
        icon: "trend",
        tone: d > 0 ? "neg" : "pos",
        title: `Прогноз ${d > 0 ? "выше" : "ниже"} обычного на ${Math.abs(d)}%`,
        text: `К концу месяца выйдет около ${money(k.value.forecast)}, обычно — ${money(trendAvg.value)}.`,
      });
    }
  }

  const minDiff = Math.max(3000, exp * 0.03);
  const grew = categories.value
    .filter((c) => c.prev > 0 && c.total - c.prev >= minDiff && c.delta >= 25)
    .sort((a, b) => b.total - b.prev - (a.total - a.prev))[0];
  if (grew) {
    res.push({
      icon: "arrowUp",
      tone: "neg",
      title: `«${grew.name}» растёт`,
      text: `${money(grew.total)} против ${money(grew.prev)} к тем же дням ${prevLabelGen.value} (+${grew.delta}%).`,
    });
  }
  const prevMap = groupExpenses(prev.value);
  const nowMap = groupExpenses(cur.value);
  const fell = [...prevMap.values()]
    .map((p) => ({ ...p, now: nowMap.get(p.key)?.total || 0 }))
    .filter((p) => p.total - p.now >= minDiff)
    .sort((a, b) => b.total - b.now - (a.total - a.now))[0];
  if (fell) {
    res.push({
      icon: "arrowDown",
      tone: "pos",
      title: `${inProgress.value ? "Пока меньше" : "Меньше"} на «${fell.name}»`,
      text: `${money(fell.now)} против ${money(fell.total)} к тем же дням ${prevLabelGen.value}.`,
    });
  }

  if (planRows.value.length) {
    const over = planRows.value.filter((p) => p.totalSpent - p.amount >= 100);
    if (over.length) {
      const sumOver = over.reduce((s, p) => s + p.totalSpent - p.amount, 0);
      res.push({
        icon: "target",
        tone: "neg",
        title: `Перерасход в ${over.length} ${plural(over.length, "категории", "категориях", "категориях")}`,
        text: `Сверх плана ${money(sumOver)}. Больше всего — «${over.sort((a, b) => b.totalSpent - b.amount - (a.totalSpent - a.amount))[0].name}».`,
      });
    } else {
      res.push({
        icon: "target",
        tone: "pos",
        title: "Все категории в рамках плана",
        text: `Потрачено ${money(planSum.value.spent)} из ${money(planSum.value.amount)}.`,
      });
    }
  }

  if (unplanned.value.total > 0 && unplanned.value.share >= 0.1) {
    res.push({
      icon: "tag",
      tone: "warn",
      title: `${Math.round(unplanned.value.share * 100)}% трат — без плана`,
      text: `${money(unplanned.value.total)} ушло в категории без суммы плана.`,
    });
  }

  if (savingsNow.value !== null && savingsAvg.value !== null) {
    const d = savingsNow.value - savingsAvg.value;
    res.push({
      icon: "coin",
      tone: savingsNow.value < 0 ? "neg" : d >= 0 ? "pos" : "warn",
      title:
        savingsNow.value < 0 ? "Расходы больше доходов" : `Отложено ${savingsNow.value}% дохода`,
      text: `Обычно — ${savingsAvg.value}%. ${d >= 0 ? "Лучше" : "Хуже"} среднего на ${Math.abs(d)} п.п.`,
    });
  }

  if (exp > 0 && topExpenses.value.length >= 3) {
    const top3 = topExpenses.value.slice(0, 3).reduce((s, o) => s + o.amount, 0);
    const share = Math.round((top3 / exp) * 100);
    if (share >= 35) {
      res.push({
        icon: "receipt",
        tone: "info",
        title: `Три покупки — ${share}% расходов`,
        text: `Самая крупная: ${topExpenses.value[0].comment || topExpenses.value[0].limitName || "без категории"}, ${money(topExpenses.value[0].amount)}.`,
      });
    }
  }

  const fees = cur.value.filter((o) => o.isFee).reduce((s, o) => s + o.amount, 0);
  if (fees > 0) {
    res.push({ icon: "swap", tone: "warn", title: "Комиссии за переводы", text: `За месяц — ${money(fees)}.` });
  }

  if (daily.value.zeroDays >= 3 && exp > 0) {
    res.push({
      icon: "calendar",
      tone: "info",
      title: `${daily.value.zeroDays} ${plural(daily.value.zeroDays, "день", "дня", "дней")} без трат`,
      text: `Из ${elapsed.value} прошедших. Самый дорогой день — ${daily.value.maxLabel}, ${money(daily.value.maxSum)}.`,
    });
  }

  return res.slice(0, 7);
});

// ---------- Капитал ----------

const capital = ref(null);
const capLoading = ref(false);
let capKey = null;

async function loadCapital() {
  const key = `${props.startDate}:${props.endDate}`;
  if (capKey === key && capital.value) return;
  capKey = key;
  capLoading.value = true;
  try {
    const months = monthsBack(6);
    const res = await Promise.all(
      months.map(async (m) => {
        const last = m.current ? props.endDate : m.b - 24 * 60 * 60 * 1000;
        const [acc, debts] = await Promise.all([getAccounts(fmt(m.a), fmt(last)), getDebts(fmt(m.a), fmt(last))]);
        return { m, acc, debts };
      }),
    );
    if (capKey !== key) return;
    const points = [];
    for (const { m, acc, debts } of res) {
      if (!acc.length) continue; // месяц не заводили
      const balances = acc.reduce((s, a) => s + a.opening + a.balanceDiff, 0);
      const lent = debts.filter((d) => d.direction === "lent").reduce((s, d) => s + d.remaining, 0);
      const borrowed = debts.filter((d) => d.direction !== "lent").reduce((s, d) => s + d.remaining, 0);
      points.push({ label: m.short, current: m.current, balances, lent, borrowed, net: balances + lent - borrowed });
    }
    const last = res[res.length - 1];
    const now = points.find((p) => p.current) || { balances: 0, lent: 0, borrowed: 0, net: 0 };
    const prevPoint = points.filter((p) => !p.current).pop();

    const totalBal = now.balances > 0 ? now.balances : 1;
    const accounts = last.acc
      .map((a) => ({
        id: a.id,
        name: a.name,
        balance: a.opening + a.balanceDiff,
        diff: a.balanceDiff,
        theme: accountTheme(a),
      }))
      .map((a) => ({ ...a, share: a.balance / totalBal }))
      .sort((a, b) => b.balance - a.balance);

    const people = new Map();
    for (const d of last.debts) {
      if (d.remaining <= 0.005) continue;
      const pk = d.personId ?? d.debtFrom;
      const p = people.get(pk) || { key: pk, name: d.debtFrom || "Без имени", net: 0, count: 0, oldest: null };
      p.net += d.direction === "lent" ? d.remaining : -d.remaining;
      p.count++;
      const t = parseDate(d.date).getTime();
      p.oldest = p.oldest === null ? t : Math.min(p.oldest, t);
      people.set(pk, p);
    }

    capital.value = {
      points,
      now,
      // изменение от конца прошлого месяца
      change: prevPoint ? now.net - prevPoint.net : null,
      accounts,
      people: [...people.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
    };
  } catch (e) {
    capKey = null;
    capital.value = null;
    console.error(e);
  } finally {
    if (capKey === key || capKey === null) capLoading.value = false;
  }
}

watch(
  () => [section.value, props.startDate, props.endDate],
  () => {
    if (section.value === "capital") loadCapital();
  },
  { immediate: true },
);
watch(
  () => [props.startDate, props.endDate],
  () => {
    if (section.value !== "capital") capital.value = null;
  },
);

const worthData = computed(() => {
  const pts = capital.value?.points || [];
  return {
    labels: pts.map((p) => p.label),
    datasets: [
      {
        label: "Чистые активы",
        data: pts.map((p) => p.net),
        borderColor: INK,
        backgroundColor: "rgba(17, 18, 22, 0.07)",
        fill: true,
        cubicInterpolationMode: "monotone",
        pointRadius: 3,
        pointBackgroundColor: INK,
        borderWidth: 2.5,
      },
      {
        label: "На счетах",
        data: pts.map((p) => p.balances),
        borderColor: "#8a8c93",
        borderDash: [5, 4],
        fill: false,
        cubicInterpolationMode: "monotone",
        pointRadius: 0,
        borderWidth: 1.5,
      },
    ],
  };
});

const worthOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { grid: { display: false } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } },
  },
};

// ---------- Форматирование ----------

function money(n) {
  return Math.round(n || 0).toLocaleString("ru-RU") + " ₸";
}
function whole(n) {
  return Math.round(n || 0).toLocaleString("ru-RU");
}
function compact(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " млн";
  if (a >= 1e3) return Math.round(v / 1e3) + " тыс";
  return String(v);
}
function compactMoney(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " млн ₸";
  if (a >= 1e4) return Math.round(v / 1e3).toLocaleString("ru-RU") + " тыс ₸";
  return money(v);
}
function shortDate(ms) {
  return new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
}
const arrow = (d) => (d > 0 ? "▲" : d < 0 ? "▼" : "•");
function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}
</script>

<style scoped>
.an {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.an-empty,
.none {
  padding: 22px 0;
  text-align: center;
  color: var(--muted);
  font-size: 14px;
}
.pos {
  color: var(--pos);
}
.neg {
  color: var(--neg);
}

/* KPI */
.kpis {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.kpi {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: var(--shadow);
}
.kpi-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.kpi-val {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kpi-sub {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
  line-height: 1.3;
}

/* Прогноз */
.forecast {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--ink);
  color: #fff;
  box-shadow: var(--shadow);
}
.forecast-ic {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.12);
}
.forecast-main,
.forecast-cmp {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.forecast-main {
  flex: 1;
}
.forecast span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.7);
}
.forecast-main b {
  font-size: 18px;
  font-weight: 800;
}
.forecast-cmp {
  text-align: right;
}
.forecast-cmp b {
  font-size: 14px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
}

/* Карточки */
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
  min-height: 30px;
}
.card-head h3 {
  margin: 0;
  white-space: nowrap;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.card-note {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  text-align: right;
}
.foot-note {
  margin: 14px 0 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.4;
}

.rows {
  display: flex;
  flex-direction: column;
}
.line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.name {
  min-width: 0;
  font-weight: 700;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.amt {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}
.line.sub {
  margin-top: 5px;
  font-size: 12px;
  color: var(--muted);
  align-items: center;
}

/* Пончик */
.donut {
  position: relative;
  height: 210px;
  margin-bottom: 8px;
}
.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  gap: 2px;
}
.donut-center span,
.donut-center small {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.donut-center b {
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

/* Строка категории */
.cat {
  display: grid;
  grid-template-columns: 10px 1fr;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.cat:first-child {
  border-top: 0;
}
.dot {
  width: 10px;
  height: 10px;
  margin-top: 5px;
  border-radius: 3px;
}
.cat-main {
  min-width: 0;
}
.share {
  height: 5px;
  margin-top: 8px;
  border-radius: 99px;
  background: var(--line-soft);
  overflow: hidden;
}
.share > span {
  display: block;
  height: 100%;
  border-radius: 99px;
}
.delta {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}
.delta.neg {
  background: var(--neg-soft);
}
.delta.pos {
  background: var(--pos-soft);
}
.delta.new {
  background: var(--info-soft);
  color: var(--info);
}

.more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin-top: 6px;
  padding: 10px;
  border: 0;
  border-radius: 12px;
  background: var(--field);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}

/* План */
.plan-sum {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 6px;
  padding: 12px;
  border-radius: 14px;
  background: var(--field);
}
.plan-sum div,
.facts div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.plan-sum span,
.facts span {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.plan-sum b {
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}
.plan {
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.plan:first-child {
  border-top: 0;
}
.of {
  font-weight: 600;
  color: var(--muted);
}
.pbar {
  position: relative;
  height: 8px;
  margin-top: 8px;
  border-radius: 99px;
  background: var(--line-soft);
  box-shadow: inset 0 0 0 1px var(--line);
}
.pbar > span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--pos);
}
.pbar > span.fast {
  background: var(--warn);
}
.pbar > span.over {
  background: var(--neg);
}
.pace {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 2px;
  margin-left: -1px;
  border-radius: 2px;
  background: var(--ink);
}
.status {
  font-weight: 700;
}
.status.ok {
  color: var(--pos);
}
.status.fast {
  color: var(--warn);
}
.status.over {
  color: var(--neg);
}

/* Графики */
.chart {
  position: relative;
  height: 220px;
}
.chart.short {
  height: 170px;
}
.legend {
  display: flex;
  justify-content: center;
  gap: 18px;
  margin-top: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.lg {
  display: inline-block;
  width: 16px;
}
.lg.solid {
  height: 3px;
  border-radius: 2px;
  background: var(--neg);
}
.lg.dash {
  height: 0;
  border-top: 2px dashed #8a8c93;
}
.lg.box {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.seg {
  display: flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--field);
  box-shadow: inset 0 0 0 1px var(--line);
}
.seg button {
  white-space: nowrap;
  border: 0;
  background: none;
  padding: 5px 10px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}
.seg button.on {
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 1px 2px rgba(17, 18, 22, 0.12);
}
.facts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
}
.facts b {
  font-size: 15px;
  font-weight: 800;
  white-space: nowrap;
}
.facts span {
  white-space: nowrap;
}
.facts small {
  font-size: 11px;
  color: var(--muted);
}

/* Таблица месяцев */
.table {
  margin-top: 14px;
  font-size: 13px;
}
.tr {
  display: grid;
  grid-template-columns: 1.15fr 1fr 1fr 1fr;
  gap: 8px;
  padding: 9px 0;
  border-top: 1px solid var(--line-soft);
}
.tr > span:not(:first-child) {
  text-align: right;
  white-space: nowrap;
}
.tr > span:first-child {
  font-weight: 700;
  white-space: nowrap;
}
.tr small {
  font-weight: 500;
  color: var(--muted);
}
.tr.th {
  border-top: 0;
  padding-top: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
}
.tr.th > span:first-child {
  font-weight: 700;
}
.tr.cur {
  font-weight: 700;
}

/* Крупные траты */
.top {
  display: grid;
  grid-template-columns: 26px 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--line-soft);
}
.top:first-child {
  border-top: 0;
}
.rank {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: var(--field);
  font-size: 12px;
  font-weight: 800;
  color: var(--muted);
}
.top-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.top-main small {
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name .tag {
  margin-left: 6px;
  vertical-align: 1px;
}

/* Выбор раздела */
.picker {
  position: sticky;
  top: 8px;
  z-index: 6;
}
.pk-backdrop {
  position: fixed;
  inset: 0;
  z-index: 5;
  background: rgba(17, 18, 22, 0.18);
}
.pk-btn,
.pk-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  border: 0;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.pk-btn {
  padding: 10px 12px 10px 10px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.pk-ic {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--ink);
  color: #fff;
}
.pk-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pk-text b {
  font-size: 15.5px;
  font-weight: 800;
  letter-spacing: -0.01em;
}
.pk-text small {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pk-chev {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: var(--field);
  transition: transform 0.2s;
}
.picker.open .pk-chev {
  transform: rotate(180deg);
}
.pk-menu {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 6px);
  max-height: min(70vh, 520px);
  overflow-y: auto;
  padding: 6px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: 0 18px 40px rgba(17, 18, 22, 0.18);
}
.pk-item {
  padding: 8px;
  border-radius: 13px;
  background: none;
}
.pk-item .pk-ic {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--field);
  color: var(--ink);
}
.pk-item.on {
  background: var(--field);
}
.pk-item.on .pk-ic {
  background: var(--ink);
  color: #fff;
}
.pk-item .pk-text b {
  font-size: 14.5px;
}
.pk-enter-active,
.pk-leave-active {
  transition: opacity 0.15s, transform 0.15s;
}
.pk-enter-from,
.pk-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* Следующий раздел */
.next {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 14px 16px;
  border: 1px dashed var(--line);
  border-radius: 18px;
  background: none;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.next span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.next small {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.next b {
  font-size: 15px;
  font-weight: 800;
}

.link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: 0;
  background: none;
  padding: 4px 0;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}

/* Выводы */
.ins {
  display: grid;
  grid-template-columns: 32px 1fr;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.ins:first-child {
  border-top: 0;
  padding-top: 0;
}
.ins-ic {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--field);
  color: var(--ink);
}
.ins.t-pos .ins-ic {
  background: var(--pos-soft);
  color: var(--pos);
}
.ins.t-neg .ins-ic {
  background: var(--neg-soft);
  color: var(--neg);
}
.ins.t-warn .ins-ic {
  background: var(--warn-soft);
  color: var(--warn);
}
.ins.t-info .ins-ic {
  background: var(--info-soft);
  color: var(--info);
}
.ins-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.ins-main b {
  font-size: 14px;
  font-weight: 800;
  line-height: 1.3;
}
.ins-main span {
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.4;
}

/* Полоса структуры */
.stack-bar {
  display: flex;
  height: 12px;
  gap: 2px;
  border-radius: 99px;
  overflow: hidden;
  background: var(--line-soft);
}
.stack-bar span {
  display: block;
  height: 100%;
}
.mini-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-top: 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.mini-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.mini-legend i {
  width: 9px;
  height: 9px;
  flex-shrink: 0;
  border-radius: 3px;
}
.mini-legend b {
  color: var(--ink);
  font-weight: 800;
}

/* Раскрываемая категория */
button.cat {
  width: 100%;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.cat-wrap + .cat-wrap .cat {
  border-top: 1px solid var(--line-soft);
}
.cat-wrap:first-child .cat {
  border-top: 0;
}
.cat-detail {
  margin: 0 0 12px 22px;
  padding: 12px;
  border-radius: 14px;
  background: var(--field);
}
.chart.tiny {
  height: 110px;
}
.cd-facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 10px 0;
}
.cd-facts div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cd-facts span {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.cd-facts b {
  font-size: 14px;
  font-weight: 800;
}
.cd-list {
  display: flex;
  flex-direction: column;
}
.cd-op {
  display: grid;
  grid-template-columns: 52px 1fr auto;
  gap: 8px;
  align-items: baseline;
  padding: 7px 0;
  border-top: 1px solid var(--line);
  font-size: 13px;
}
.cd-date {
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}
.cd-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-op b {
  font-weight: 800;
  white-space: nowrap;
}
.cat-detail .more {
  background: var(--surface);
}

/* Размер покупок */
.top-facts {
  margin-top: 0;
  margin-bottom: 6px;
  padding-top: 0;
  padding-bottom: 14px;
  border-top: 0;
  border-bottom: 1px solid var(--line-soft);
}
.bucket {
  padding: 11px 0;
  border-top: 1px solid var(--line-soft);
}
.bucket:first-child {
  border-top: 0;
}
.bk-bars {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 8px;
}
.bk-bar {
  height: 5px;
  border-radius: 99px;
  background: var(--line-soft);
  overflow: hidden;
}
.bk-bar span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: #b9b7ae;
}
.bk-bar.sum span {
  background: var(--ink);
}

/* План */
.plan-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 4px;
}
.ps {
  padding: 4px 9px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
}
.ps.ok {
  background: var(--pos-soft);
  color: var(--pos);
}
.ps.fast {
  background: var(--warn-soft);
  color: var(--warn);
}
.ps.over {
  background: var(--neg-soft);
  color: var(--neg);
}
.pbar > span.inc {
  background: var(--pos);
}
.status.wait {
  color: var(--muted);
}
.cat.static {
  cursor: default;
}

/* Диапазон дохода */
.range-bar {
  position: relative;
  height: 10px;
  margin: 8px 6px 4px;
  border-radius: 99px;
  background: var(--line-soft);
}
.rb-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 99px;
  background: #9fd3b5;
}
.rb-avg,
.rb-cur {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border-radius: 50%;
  border: 2px solid #fff;
}
.rb-avg {
  background: var(--pos);
}
.rb-cur {
  background: var(--info);
}

/* Время суток */
.bands {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-bottom: 14px;
}
.band {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 10px 4px;
  border-radius: 13px;
  background: var(--field);
  min-width: 0;
}
.band span {
  font-size: 12.5px;
  font-weight: 700;
}
.band small {
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}
.band b {
  margin-top: 4px;
  font-size: 17px;
  font-weight: 800;
}
.band.peak {
  background: var(--ink);
  color: #fff;
}
.band.peak small {
  color: rgba(255, 255, 255, 0.7);
}

/* Таблица сравнения категорий */
.table.cmp .tr {
  grid-template-columns: 1.6fr 1fr 1fr;
}
.ellipsis {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.table.cmp .tr > span:first-child {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Капитал */
.worth {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 18px;
  border-radius: 22px;
  background: var(--ink);
  color: #fff;
  box-shadow: var(--shadow);
}
.worth > span {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.7);
}
.worth > b {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.03em;
}
.worth > small {
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
}
.worth > small.up {
  background: rgba(78, 200, 130, 0.18);
  color: #7fe0a6;
}
.worth > small.down {
  background: rgba(244, 91, 77, 0.2);
  color: #ff9b90;
}
.worth-split {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}
.worth-split div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.worth-split span {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.65);
}
.worth-split b {
  font-size: 13.5px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lg.solid.ink {
  background: var(--ink);
}
.acc {
  display: grid;
  grid-template-columns: 26px 1fr;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.acc:first-child {
  border-top: 0;
}
.acc-dot {
  width: 26px;
  height: 18px;
  margin-top: 1px;
  border-radius: 5px;
}
.rank.av {
  border-radius: 50%;
  background: var(--ink);
  color: #fff;
}
</style>
