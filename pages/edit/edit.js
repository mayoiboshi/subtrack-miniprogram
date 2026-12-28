const store = require('../../utils/store');
const S = require('../../utils/subscriptions');
const C = require('../../utils/catalog');
const X = require('../../utils/exchange');
const TZ = require('../../utils/timezone');

const EMPTY_FORM = {
  name: '',
  category: 'other',
  amount: '',
  currency: 'CNY',
  cnyAmount: '',
  exchangeRate: '',
  exchangeRateDate: '',
  exchangeRateSource: '',
  exchangeRateProvider: '',
  cycle: 'monthly',
  intervalCount: '1',
  intervalUnit: 'month',
  startDate: '',
  startTime: '',
  startAt: null,
  timeZone: '',
  trialEnabled: false,
  trialDays: '7',
  trialPrice: '0',
  autoRenew: true,
  paymentMethod: 'wechat',
  iconId: '',
  customIconPath: '',
  note: '',
};

const ICON_CATEGORIES = [{ value: 'all', label: '全部' }].concat(
  S.CATEGORIES.map((item) => ({
    value: item.value,
    label: item.label,
  }))
);

Page({
  data: {
    id: '',
    isEdit: false,
    form: Object.assign({}, EMPTY_FORM),
    categories: S.CATEGORIES,
    cycles: S.CYCLES,
    intervalUnits: S.INTERVAL_UNITS,
    paymentMethods: S.PAYMENT_METHODS,
    currencyLabels: S.CURRENCIES.map((item) => item.label),
    currencyIndex: 0,
    currencyLabel: S.CURRENCIES[0].label,
    currencySymbol: S.CURRENCIES[0].symbol,
    errors: {},
    exchangeLoading: false,
    convertedCny: '--',
    exchangeRateText: '',
    exchangeStatus: '',
    exchangeError: '',
    previewMonthly: '',
    previewNext: '',
    previewNextLabel: '下次续费',
    trialHint: '',
    timeZones: [],
    timeZoneIndex: 0,
    timeZoneLabel: '',
    timeZoneHint: '',
    iconPreview: { type: 'emoji', src: '', emoji: '✨' },
    iconTitle: '分类默认图标',
    iconSub: '点击选择品牌图标，或上传自己的图片',
    iconSheetOpen: false,
    brandCount: C.BRAND_ICONS.length,
    iconCategories: ICON_CATEGORIES,
    iconCategory: 'all',
    iconQuery: '',
    filteredBrands: [],
  },

  onLoad(options) {
    const id = options && options.id ? options.id : '';
    if (id) {
      let sub;
      try {
        sub = store.getById(id);
      } catch (error) {
        wx.showToast({ title: error.message, icon: 'none' });
        setTimeout(() => wx.navigateBack(), 700);
        return;
      }
      if (!sub) {
        wx.showToast({ title: '没有找到这条订阅', icon: 'none' });
        setTimeout(() => wx.navigateBack(), 700);
        return;
      }
      let currencyIndex = 0;
      S.CURRENCIES.forEach((item, index) => {
        if (item.value === sub.currency) currencyIndex = index;
      });
      const currency = S.CURRENCIES[currencyIndex];
      const validUnits = ['day', 'month', 'year'];
      const unit =
        validUnits.indexOf(sub.intervalUnit) !== -1
          ? sub.intervalUnit
          : 'month';
      const paymentMethod = sub.paymentMethod || 'other';
      this._iconTouched = true;
      this._originalCustomIconPath = sub.customIconPath || '';
      const timeZone = TZ.normalizeTimeZone(
        sub.timeZone,
        TZ.getDeviceTimeZone()
      );
      const startAt = S.resolveStartAt(sub);
      const parts = startAt !== null ? TZ.getZonedParts(startAt, timeZone) : null;
      const startDate = parts
        ? TZ.getZonedDateKey(startAt, timeZone)
        : S.formatDate(new Date(), timeZone);
      const startTime = parts
        ? TZ.pad2(parts.hour) + ':' + TZ.pad2(parts.minute)
        : '00:00';
      const zoneState = this.buildTimeZoneState(timeZone, new Date());
      wx.setNavigationBarTitle({ title: '编辑订阅' });
      this.setData(
        {
          id,
          isEdit: true,
          form: {
            name: sub.name,
            category: sub.category,
            amount: String(sub.amount),
            currency: sub.currency,
            cnyAmount:
              sub.currency === 'CNY' ? '' : String(sub.cnyAmount || ''),
            exchangeRate:
              sub.currency === 'CNY'
                ? ''
                : String(S.resolveExchangeRate(sub) || ''),
            exchangeRateDate:
              sub.currency === 'CNY'
                ? ''
                : sub.exchangeRateDate || String(sub.updatedAt || '').slice(0, 10),
            exchangeRateSource:
              sub.currency === 'CNY'
                ? ''
                : sub.exchangeRateSource || 'legacy',
            exchangeRateProvider:
              sub.currency === 'CNY' ? '' : sub.exchangeRateProvider || '',
            cycle: sub.cycle,
            intervalCount: String(sub.intervalCount || 1),
            intervalUnit: unit,
            startDate,
            startTime,
            startAt,
            timeZone,
            trialEnabled: sub.trialEnabled === true,
            trialDays: String(sub.trialDays > 0 ? sub.trialDays : 7),
            trialPrice: String(S.trialPrice(sub)),
            autoRenew: sub.autoRenew !== false,
            paymentMethod,
            iconId: sub.iconId || '',
            customIconPath: sub.customIconPath || '',
            note: sub.note || '',
          },
          currencyIndex,
          currencyLabel: currency.label,
          currencySymbol: currency.symbol,
          errors: {},
          timeZones: zoneState.timeZones,
          timeZoneIndex: zoneState.timeZoneIndex,
          timeZoneLabel: zoneState.timeZoneLabel,
          timeZoneHint: zoneState.timeZoneHint,
        },
        () => {
          this.refreshIconMeta();
          this.refreshExchangeMeta();
        }
      );
      return;
    }

    this._iconTouched = false;
    this._originalCustomIconPath = '';
    const now = new Date();
    const timeZone = TZ.normalizeTimeZone(TZ.getDeviceTimeZone());
    const parts = TZ.getZonedParts(now, timeZone);
    const startDate = TZ.getZonedDateKey(now, timeZone);
    const startTime = TZ.pad2(parts.hour) + ':' + TZ.pad2(parts.minute);
    const startAt = S.parseZonedDateTime(startDate, startTime, timeZone);
    const zoneState = this.buildTimeZoneState(timeZone, now);
    wx.setNavigationBarTitle({ title: '添加订阅' });
    this.setData(
      {
        form: Object.assign({}, EMPTY_FORM, {
          startDate,
          startTime,
          startAt,
          timeZone,
          trialPrice: '0',
        }),
        timeZones: zoneState.timeZones,
        timeZoneIndex: zoneState.timeZoneIndex,
        timeZoneLabel: zoneState.timeZoneLabel,
        timeZoneHint: zoneState.timeZoneHint,
      },
      () => {
        this.refreshIconMeta();
        this.refreshExchangeMeta();
      }
    );
  },

  buildTimeZoneState(timeZone, at) {
    const zone = TZ.normalizeTimeZone(timeZone, TZ.getDeviceTimeZone());
    const now = at instanceof Date ? at : new Date();
    const options = TZ.getTimeZoneOptions(now);
    let index = 0;
    options.forEach((item, i) => {
      if (item.value === zone) index = i;
    });
    if (options[index].value !== zone) {
      options.unshift({ value: zone, label: TZ.getTimeZoneLabel(zone, now) });
      index = 0;
    }
    const deviceZone = TZ.getDeviceTimeZone();
    return {
      timeZones: options,
      timeZoneIndex: index,
      timeZoneLabel: options[index].label,
      timeZoneHint:
        '扣费日按订阅时区的本地时间计算；本机当前 ' +
        TZ.getTimeZoneLabel(deviceZone, now) +
        ' ' +
        S.formatDateTime(now, deviceZone),
    };
  },

  onUnload() {
    this._unloaded = true;
    this.discardPendingIcon();
    this._rateSeq = (this._rateSeq || 0) + 1;
  },

  noop() {},

  clearError(field) {
    if (this.data.errors[field]) {
      const patch = {};
      patch['errors.' + field] = '';
      this.setData(patch);
    }
  },

  exchangeSourceLabel(source, date, hasRate, provider) {
    if (!hasRate) return '暂无可用汇率';
    const parts = String(provider || '').split('+');
    const official = parts.indexOf('safe') !== -1;
    const backup = parts.indexOf('frankfurter') !== -1;
    const mixed = official && backup;
    let label = '已保存汇率';
    if (source === 'live') {
      label = mixed ? '官方中间价 + 参考汇率' : official ? '官方中间价' : '参考汇率';
    } else if (source === 'cache') {
      label = mixed
        ? '官方中间价 + 参考汇率 · 缓存'
        : official
          ? '官方中间价 · 缓存'
          : '缓存汇率';
    } else if (source === 'fallback') {
      label = '内置参考汇率';
    } else if (source === 'legacy') {
      label = '历史折算汇率';
    }
    return label + (date ? ' · ' + date : '');
  },

  /** 人民币金额只由「原币金额 × 汇率」得出，不接收用户手填 */
  refreshExchangeMeta() {
    const form = this.data.form;
    if (form.currency === 'CNY') {
      this.setData({
        'form.cnyAmount': '',
        convertedCny: '--',
        exchangeRateText: '',
        exchangeStatus: '',
        exchangeError: '',
      });
      this.updatePreview();
      return;
    }
    const amount = Number(form.amount);
    const rate = Number(form.exchangeRate);
    const hasAmount =
      form.amount !== '' &&
      form.amount !== null &&
      form.amount !== undefined &&
      isFinite(amount) &&
      amount > 0;
    const hasRate =
      form.exchangeRate !== '' &&
      form.exchangeRate !== null &&
      form.exchangeRate !== undefined &&
      isFinite(rate) &&
      rate > 0;
    const computed = hasAmount && hasRate ? S.round2(amount * rate) : null;
    const convertedCny =
      computed === null ? '--' : S.formatNumber(computed, 2);
    const rateDecimals = hasRate ? (rate < 0.001 ? 8 : rate < 0.01 ? 6 : 4) : 4;
    this.setData({
      'form.cnyAmount': computed === null ? '' : String(computed),
      convertedCny,
      exchangeRateText: hasRate
        ? '1 ' +
          form.currency +
          ' = ' +
          S.formatNumber(rate, rateDecimals) +
          ' CNY'
        : '等待获取 ' + form.currency + ' 汇率',
      exchangeStatus: this.data.exchangeLoading
        ? '正在获取最新汇率…'
        : this.exchangeSourceLabel(
            form.exchangeRateSource,
            form.exchangeRateDate,
            hasRate,
            form.exchangeRateProvider
          ),
    });
    this.updatePreview();
  },

  loadRates(force) {
    const currency = this.data.form.currency;
    if (currency === 'CNY') return Promise.resolve();
    const seq = (this._rateSeq || 0) + 1;
    this._rateSeq = seq;
    this.setData({
      exchangeLoading: true,
      exchangeStatus: '正在获取最新汇率…',
      exchangeError: '',
    });
    const ready = X.getRates({ force: Boolean(force) }).then((snapshot) => {
      if (seq !== this._rateSeq || this.data.form.currency !== currency) return;
      const rate = X.getRate(snapshot.rates, currency);
      if (!(rate > 0)) return;
      this.setData({
        'form.exchangeRate': rate,
        'form.exchangeRateDate': snapshot.date,
        'form.exchangeRateSource': snapshot.source,
        'form.exchangeRateProvider': snapshot.provider || '',
        'errors.cnyAmount': '',
        exchangeLoading: false,
        exchangeError: snapshot.error
          ? '联网失败：' + snapshot.error + '；已自动使用兜底汇率'
          : '',
      });
      this.refreshExchangeMeta();
      if (force) {
        wx.showToast({
          title:
            snapshot.source === 'live'
              ? snapshot.provider === 'safe'
                ? '已更新为官方中间价'
                : snapshot.provider === 'safe+frankfurter'
                  ? '已更新为官方中间价 + 参考汇率'
                  : '已更新为参考汇率'
              : snapshot.source === 'cache'
                ? '官方汇率暂不可用，沿用缓存汇率'
                : '官方汇率暂不可用，使用内置汇率',
          icon: 'none',
        });
      }
    });
    this._rateReady = ready;
    return ready;
  },

  onRefreshRate() {
    if (this.data.exchangeLoading) return;
    this.loadRates(true);
  },

  onNameInput(event) {
    const value = event.detail.value;
    const patch = { 'form.name': value };
    if (!this.data.isEdit && !this._iconTouched) {
      const brand = C.matchBrandByName(value);
      patch['form.iconId'] = brand ? brand.id : '';
      patch['form.customIconPath'] = '';
    }
    this.setData(patch);
    this.clearError('name');
    if (patch['form.iconId'] !== undefined) this.refreshIconMeta();
  },

  refreshIconMeta(callback) {
    const form = this.data.form;
    const category = S.getCategory(form.category);
    const view = C.getIconView(
      form.iconId,
      form.customIconPath,
      category.icon
    );
    let title = '分类默认图标';
    let sub = '点击选择品牌图标，或上传自己的图片';
    if (view.type === 'image') {
      if (form.iconId === 'custom') {
        title = '自定义图标';
        sub = '来自本地图片 · 点击可替换';
      } else {
        const brand = C.getBrand(form.iconId);
        title = brand ? brand.name : '品牌图标';
        sub = '内置品牌图标 · 点击更换';
      }
    }
    this.setData(
      { iconPreview: view, iconTitle: title, iconSub: sub },
      callback
    );
  },

  openIconSheet() {
    this.setData({
      iconSheetOpen: true,
      iconQuery: '',
      iconCategory: 'all',
      filteredBrands: this.filterBrands('', 'all'),
    });
  },

  closeIconSheet() {
    this.setData({ iconSheetOpen: false });
  },

  filterBrands(query, category) {
    const brands = C.searchBrands(query, category);
    if (!query.trim() && category === 'all') {
      const current = this.data.form.category;
      brands.sort((a, b) => Number(b.category === current) - Number(a.category === current));
    }
    return brands.map(({ id, name, asset, category }) => ({
      id, name, category, src: '/' + asset,
    }));
  },

  onBrandSearch(event) {
    const value = event.detail.value;
    this.setData({
      iconQuery: value,
      filteredBrands: this.filterBrands(value, this.data.iconCategory),
    });
  },

  onIconCategoryTap(event) {
    const value = event.currentTarget.dataset.value;
    this.setData({
      iconCategory: value,
      filteredBrands: this.filterBrands(this.data.iconQuery, value),
    });
  },

  discardPendingIcon() {
    if (this._pendingIcon) this.removeSavedIcon(this._pendingIcon);
    this._pendingIcon = '';
  },

  applyIcon(iconId, customIconPath) {
    this.discardPendingIcon();
    this._pendingIcon = customIconPath || '';
    this._iconTouched = true;
    this.setData(
      {
        'form.iconId': iconId,
        'form.customIconPath': customIconPath || '',
        iconSheetOpen: false,
      },
      () => this.refreshIconMeta()
    );
  },

  onBrandTap(event) {
    const brand = C.getBrand(event.currentTarget.dataset.id);
    if (!brand) return;
    this.applyIcon(brand.id, '');
  },

  onDefaultIconTap() {
    this.applyIcon('', '');
  },

  onCustomIconTap() {
    const failed = () => {
      if (!this._unloaded) wx.showToast({ title: '图标保存失败，请重试', icon: 'none' });
    };
    const handlePath = (tempFilePath) => {
      if (!tempFilePath) return;
      if (typeof wx.saveFile === 'function') {
        wx.saveFile({
          tempFilePath,
          success: (result) => {
            const path = result.savedFilePath;
            if (!path) return failed();
            if (this._unloaded || this._saving) return this.removeSavedIcon(path);
            this.applyIcon('custom', path);
          },
          fail: failed,
        });
      } else {
        failed();
      }
    };

    if (typeof wx.chooseMedia === 'function') {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (result) => {
          const file =
            result.tempFiles && result.tempFiles.length
              ? result.tempFiles[0]
              : null;
          handlePath(file && file.tempFilePath);
        },
        fail: () => {},
      });
    } else if (typeof wx.chooseImage === 'function') {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (result) => {
          const path =
            result.tempFilePaths && result.tempFilePaths.length
              ? result.tempFilePaths[0]
              : '';
          handlePath(path);
        },
        fail: () => {},
      });
    } else {
      wx.showToast({ title: '当前微信版本不支持选择图片', icon: 'none' });
    }
  },

  onCategoryTap(event) {
    this.setData({ 'form.category': event.currentTarget.dataset.value });
    this.refreshIconMeta();
  },

  onAmountInput(event) {
    this.setData({ 'form.amount': event.detail.value });
    this.clearError('amount');
    this.refreshExchangeMeta();
  },

  onCurrencyChange(event) {
    const index = Number(event.detail.value);
    const currency = S.CURRENCIES[index];
    const patch = {
      currencyIndex: index,
      currencyLabel: currency.label,
      currencySymbol: currency.symbol,
      'form.currency': currency.value,
    };
    if (currency.value === 'CNY') {
      this._rateSeq = (this._rateSeq || 0) + 1;
      patch['form.exchangeRate'] = '';
      patch['form.exchangeRateDate'] = '';
      patch['form.exchangeRateSource'] = '';
      patch['form.exchangeRateProvider'] = '';
      patch.exchangeLoading = false;
      patch.exchangeError = '';
      patch['form.cnyAmount'] = '';
      patch['errors.cnyAmount'] = '';
      this.setData(patch);
      this.refreshExchangeMeta();
      return;
    }
    const hasRate =
      this.data.form.currency === currency.value &&
      Number(this.data.form.exchangeRate) > 0;
    if (hasRate) {
      this.setData(patch);
      this.refreshExchangeMeta();
      return;
    }
    this._rateSeq = (this._rateSeq || 0) + 1;
    patch['form.exchangeRate'] = '';
    patch['form.exchangeRateDate'] = '';
    patch['form.exchangeRateSource'] = '';
    patch['form.exchangeRateProvider'] = '';
    patch['form.cnyAmount'] = '';
    patch['errors.cnyAmount'] = '';
    patch.exchangeError = '';
    patch.exchangeLoading = true;
    this.setData(patch);
    this.refreshExchangeMeta();
    this.loadRates(false);
  },

  onCycleTap(event) {
    const cycle = event.currentTarget.dataset.value;
    const patch = { 'form.cycle': cycle };
    if (cycle === 'once') patch['form.autoRenew'] = false;
    if (cycle === 'custom') {
      const unit = this.data.form.intervalUnit;
      if (['day', 'month', 'year'].indexOf(unit) === -1) {
        patch['form.intervalUnit'] = 'month';
      }
    }
    this.setData(patch);
    this.clearError('cycle');
    this.clearError('intervalCount');
    this.clearError('intervalUnit');
    this.updatePreview();
  },

  onIntervalCountInput(event) {
    this.setData({ 'form.intervalCount': event.detail.value });
    this.clearError('intervalCount');
    this.updatePreview();
  },

  onIntervalUnitTap(event) {
    this.setData({ 'form.intervalUnit': event.currentTarget.dataset.value });
    this.clearError('intervalUnit');
    this.updatePreview();
  },

  onDateChange(event) {
    const startDate = event.detail.value;
    const form = this.data.form;
    const startAt = S.parseZonedDateTime(
      startDate,
      form.startTime,
      form.timeZone
    );
    this.setData({
      'form.startDate': startDate,
      'form.startAt': startAt,
    });
    this.clearError('startDate');
    this.updatePreview();
  },

  onStartTimeChange(event) {
    const startTime = event.detail.value;
    const form = this.data.form;
    const startAt = S.parseZonedDateTime(
      form.startDate,
      startTime,
      form.timeZone
    );
    this.setData({
      'form.startTime': startTime,
      'form.startAt': startAt,
    });
    this.clearError('startDate');
    this.updatePreview();
  },

  onTimeZoneChange(event) {
    const index = Number(event.detail.value);
    const option = this.data.timeZones[index];
    if (!option) return;
    const form = this.data.form;
    const startAt = S.parseZonedDateTime(
      form.startDate,
      form.startTime,
      option.value
    );
    const state = this.buildTimeZoneState(option.value, new Date());
    this.setData({
      'form.timeZone': option.value,
      'form.startAt': startAt,
      timeZones: state.timeZones,
      timeZoneIndex: state.timeZoneIndex,
      timeZoneLabel: state.timeZoneLabel,
      timeZoneHint: state.timeZoneHint,
    });
    this.clearError('timeZone');
    this.clearError('startDate');
    this.updatePreview();
  },

  onTrialToggle(event) {
    const enabled = event.detail.value === true;
    const patch = { 'form.trialEnabled': enabled };
    if (enabled && !this.data.form.trialDays) patch['form.trialDays'] = '7';
    if (enabled && (this.data.form.trialPrice === '' || this.data.form.trialPrice === undefined)) {
      patch['form.trialPrice'] = '0';
    }
    this.setData(patch);
    this.clearError('trialDays');
    this.clearError('trialPrice');
    this.updatePreview();
  },

  onTrialDaysInput(event) {
    this.setData({ 'form.trialDays': event.detail.value });
    this.clearError('trialDays');
    this.updatePreview();
  },

  onTrialPriceInput(event) {
    this.setData({ 'form.trialPrice': event.detail.value });
    this.clearError('trialPrice');
    this.updatePreview();
  },

  onPaymentTap(event) {
    this.setData({
      'form.paymentMethod': event.currentTarget.dataset.value,
    });
    this.clearError('paymentMethod');
  },

  onAutoRenewChange(event) {
    this.setData({ 'form.autoRenew': event.detail.value });
  },

  onNoteInput(event) {
    this.setData({ 'form.note': event.detail.value });
  },

  updatePreview() {
    const form = this.data.form;
    const amount = Number(form.amount);
    const schedule = S.getSchedule(form);
    const trialDays = S.trialDays(form);
    const timeZone = TZ.normalizeTimeZone(form.timeZone, TZ.getDeviceTimeZone());
    const cny = form.currency === 'CNY' ? amount : Number(form.cnyAmount);

    let previewMonthly = '';
    if (isFinite(amount) && amount > 0) {
      if (!schedule.recurring) {
        previewMonthly = '一次性支出';
      } else if (isFinite(cny) && cny > 0) {
        previewMonthly = S.formatCNY(cny / schedule.months);
      }
    }

    const next = S.nextRenewal(form);
    const firstBilling = S.getBillingStart(form);
    const trialCharge = next ? S.isTrialCharge(form, next) : false;
    const nextIsTrialFirstCharge = Boolean(
      next &&
        firstBilling &&
        trialDays > 0 &&
        next.getTime() === firstBilling.getTime() &&
        !trialCharge
    );
    let previewNext = '';
    let previewNextLabel = '下次续费';
    if (trialCharge) {
      previewNext = S.formatDateTime(next, timeZone);
      previewNextLabel = '试用扣费';
    } else if (nextIsTrialFirstCharge) {
      previewNext = S.formatDateTime(next, timeZone);
      previewNextLabel = '试用后首扣';
    } else if (schedule.recurring) {
      previewNext = next ? S.formatDateTime(next, timeZone) : '暂未计算';
    } else if (next) {
      previewNext = S.formatDateTime(next, timeZone);
    } else {
      previewNext = '无续费日';
      previewNextLabel = '扣费方式';
    }

    let trialHint = '关闭时按开始时间直接进入计费周期';
    if (form.trialEnabled) {
      const days = Number(form.trialDays);
      const billingStart = S.getBillingStart(form);
      const price = Number(form.trialPrice === '' ? 0 : form.trialPrice);
      if (
        isFinite(days) &&
        Math.floor(days) === days &&
        days >= 1 &&
        days <= 365 &&
        billingStart
      ) {
        const startText =
          form.startDate + ' ' + form.startTime + '（' + timeZone + '）';
        const billingText = S.formatDateTime(billingStart, timeZone);
        if (!isFinite(price) || price < 0) {
          trialHint = '试用价不能小于 0，填 0 表示免费试用';
        } else if (S.round2(price) >= amount) {
          trialHint = '低价试用价需低于常规价 ' + S.formatMoney(amount, form.currency);
        } else if (S.round2(price) > 0) {
          trialHint =
            startText +
            ' 起以 ' +
            S.formatMoney(price, form.currency) +
            ' 试用 ' +
            days +
            ' 天，' +
            billingText +
            ' 首次扣费 ' +
            S.formatMoney(amount, form.currency);
        } else {
          trialHint =
            startText +
            ' 起免费试用 ' +
            days +
            ' 天，' +
            billingText +
            ' 首次扣费 ' +
            S.formatMoney(amount, form.currency);
        }
      } else {
        trialHint = '试用天数请填 1–365 的整数';
      }
    }

    this.setData({
      previewMonthly,
      previewNext,
      previewNextLabel,
      trialHint,
    });
  },

  removeSavedIcon(path) {
    if (!path) return;
    if (typeof wx.removeSavedFile !== 'function') return;
    try {
      wx.removeSavedFile({ filePath: path, fail: () => {} });
    } catch (error) {
      // 清理旧图标失败不影响保存结果
    }
  },

  onSave() {
    if (this._saving) return;
    const validation = S.validateSubscription(this.data.form);
    if (!validation.ok) {
      this.setData({ errors: validation.errors });
      const firstKey = Object.keys(validation.errors)[0];
      wx.showToast({
        title: validation.errors[firstKey],
        icon: 'none',
      });
      return;
    }
    this._saving = true;
    let saved;
    try {
      saved = store.save(this.data.form, this.data.isEdit ? this.data.id : null);
    } catch (error) {
      this._saving = false;
      wx.showModal({
        title: '保存失败',
        content: (error && error.message) || '本地存储写入失败',
        showCancel: false,
      });
      return;
    }
    if (this._pendingIcon === saved.customIconPath) this._pendingIcon = '';
    const oldPath = this._originalCustomIconPath;
    if (oldPath && oldPath !== saved.customIconPath) {
      this.removeSavedIcon(oldPath);
    }
    wx.showToast({
      title: this.data.isEdit ? '已保存' : '已添加',
      icon: 'success',
      duration: 700,
    });
    setTimeout(() => wx.navigateBack(), 550);
  },

  onAddCalendar() {
    const form = this.data.form;
    const validation = S.validateSubscription(form);
    if (!validation.ok) {
      this.setData({ errors: validation.errors });
      const firstKey = Object.keys(validation.errors)[0];
      wx.showToast({ title: validation.errors[firstKey], icon: 'none' });
      return;
    }
    const next = S.nextRenewal(form);
    if (!next) {
      wx.showToast({ title: '该周期没有续费日，无需添加提醒', icon: 'none' });
      return;
    }
    if (typeof wx.addPhoneCalendar !== 'function') {
      wx.showToast({ title: '当前微信版本不支持日历 API', icon: 'none' });
      return;
    }
    const timeZone = TZ.normalizeTimeZone(
      form.timeZone,
      TZ.getDeviceTimeZone()
    );
    const parts = TZ.getZonedParts(next, timeZone);
    const startTime = TZ.zonedDateTimeToTimestamp(
      parts.year,
      parts.month,
      parts.day,
      9,
      0,
      0,
      timeZone
    );
    const trialCharge = S.isTrialCharge(form, next.getTime());
    const firstBilling = S.getBillingStart(form);
    const trialFirstCharge = Boolean(
      S.trialDays(form) > 0 &&
        firstBilling &&
        !trialCharge &&
        next.getTime() === firstBilling.getTime()
    );
    const amount = trialCharge ? S.trialPrice(form) : Number(form.amount);
    let description =
      '时间：' +
      S.formatDateTime(next, timeZone) +
      '（' +
      timeZone +
      '）；金额：' +
      S.formatMoney(amount, form.currency);
    if (trialCharge) {
      description +=
        '（低价试用，共 ' +
        S.trialDays(form) +
        ' 天，之后常规价 ' +
        S.formatMoney(Number(form.amount), form.currency) +
        '）';
    } else if (trialFirstCharge) {
      description += '（试用结束后首次常规扣费）';
    }
    description +=
      '，周期：' +
      S.scheduleLabel(form) +
      (form.note ? '，备注：' + form.note : '');
    wx.addPhoneCalendar({
      title: form.name.trim() + (trialCharge ? ' 试用扣费提醒' : ' 续费提醒'),
      startTime: Math.floor(startTime / 1000),
      endTime: Math.floor(startTime / 1000) + 1800,
      description,
      alarm: true,
      alarmOffset: 0,
      success: () => {
        wx.showToast({ title: '已添加到手机日历', icon: 'success' });
      },
      fail: (error) => {
        const message = (error && error.errMsg) || '';
        if (message.indexOf('cancel') !== -1) return;
        wx.showToast({
          title: '添加失败，请检查日历权限',
          icon: 'none',
        });
      },
    });
  },

  onDelete() {
    if (!this.data.isEdit) return;
    const name = this.data.form.name || '这条订阅';
    wx.showModal({
      title: '删除订阅',
      content: '确定删除「' + name + '」吗？删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#E5484D',
      success: (result) => {
        if (!result.confirm) return;
        let old;
        try {
          old = store.getById(this.data.id);
          store.remove(this.data.id);
        } catch (error) {
          wx.showToast({ title: error.message, icon: 'none' });
          return;
        }
        if (old && old.customIconPath) this.removeSavedIcon(old.customIconPath);
        wx.showToast({ title: '已删除', icon: 'success', duration: 700 });
        setTimeout(() => wx.navigateBack(), 500);
      },
    });
  },
});
